// WebGPU's glass lens (SPEC "Glass lens" rules 1-3, 5-8; the shared parts and the math are in lens.ts). A material
// marked with LENS_MARK is drawn by a physical lighting model whose backdrop (the transmitted view, which three's
// PhysicalLightingModel.start takes from getIBLVolumeRefraction) is sampled where the exit ray reaches the opaque scene
// behind the pane, read from the viewport depth. Every other material builds exactly three's shaders.
//
// The seam: three's node library turns a MeshPhysicalMaterial into the node class it holds for that type
// (NodeLibrary.fromMaterial, copying the material's properties, the mark included). installLens puts
// LensPhysicalNodeMaterial there when the renderer starts; Bounced light's physical class (ddgiEnvironment.ts) extends
// it, so the lens draws with Bounced light Off and On, and takes the library's class as its "three's own" to restore.
// The class only picks the lighting model; three's own model computes everything else, its transmission turned off so
// its own backdrop (a second screen sample) is never built.
//
// Loaded with the WebGPU renderer only (webgpuRenderer.ts, ddgiEnvironment.ts): the WebGL page never fetches it.
import { DepthTexture } from 'three'
import {
  abs,
  attenuationColor,
  attenuationDistance,
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cameraViewport,
  clamp,
  dFdx,
  dFdy,
  diffuseColor,
  diffuseContribution,
  dot,
  EnvironmentBRDF,
  exp,
  float,
  floor,
  Fn,
  fract,
  hash,
  int,
  ior,
  length,
  log,
  log2,
  materialReference,
  max,
  min,
  mix,
  normalize,
  normalWorld,
  normalWorldGeometry,
  perspectiveDepthToViewZ,
  positionView,
  positionWorld,
  refract,
  renderGroup,
  roughness,
  screenSize,
  screenUV,
  select,
  specularColorBlended,
  specularF90,
  textureBicubicLevel,
  thickness,
  transmission,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
  viewportOpaqueMipTexture,
} from 'three/tsl'
import { MeshPhysicalNodeMaterial, PhysicalLightingModel, type Node, type NodeBuilder, type UniformNode } from 'three/webgpu'
import { BLOCK_MAP_SCALE, HASH_COLUMN, HASH_FLIP, LENS_BLOCK, LENS_FACING_MIN, lensKnobs, lensMarkOf, PILLOW_SHARE, setLensSamples, type LensKnob, type LensMark } from './lens'

// TSL's typings are deep; as in traceNodes.ts, nodes are handled through these short names, cast where three's types
// lose the node's kind (a swizzle of a reference, a texture's sample).
type B = Node<'bool'>
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>
type V4 = Node<'vec4'>
type Sampled = Node & { sample(uv: Node): Node }

/** A knob as a uniform of the render group: one value a render for every lens shader, taken from lens.ts's knob. */
const live = (knob: LensKnob): F =>
  (uniform(knob.value).setGroup(renderGroup) as unknown as UniformNode<'float', number>).onRenderUpdate(() => knob.value) as unknown as F

/** The knobs as the shaders read them (made once: every lens shader shares them). */
const knobs = {
  curvature: live(lensKnobs.curvature),
  tilt: live(lensKnobs.tilt),
  fadeFrom: live(lensKnobs.fadeFrom),
  fadeTo: live(lensKnobs.fadeTo),
  maxBehind: live(lensKnobs.maxBehind),
  strength: { ribs: live(lensKnobs.ribs), blocks: live(lensKnobs.blocks), hammered: live(lensKnobs.hammered) },
}

// One node each for the screen's colour and depth, sampled through `.sample`: every read shares one copy a render.
// The colour is the one three's transmission reads for front-sided glass (viewportOpaqueMipTexture's singleton).
const sceneColour = viewportOpaqueMipTexture() as unknown as Sampled
const viewport = cameraViewport as unknown as V4

/**
 * The depth copy for targets of one sample count: its own texture per count, not three's shared one. A depth copy is
 * made multisampled or not by the first target it is copied from, and a shader declares it as it stands when the shader
 * is built. The page draws straight to the canvas (1 sample) until the effects pipeline takes over, then into the scene
 * pass (4), so one shared copy was 1-sampled when the scene pass's shader was built and 4-sampled when it was bound, and
 * WebGPU refused the pipeline (seen on 5206, 2026-12-17). A lens shader is keyed by its target's samples (lens.ts LENS_SAMPLES),
 * so each copy is only ever made and read at one count.
 */
const depthBySamples = new Map<number, Sampled>()
const sceneDepthFor = (samples: number): Sampled => {
  let depth = depthBySamples.get(samples)
  if (!depth) {
    // The third argument (the texture) is in three's code (setParameterLength(0, 3)), not yet in its types.
    const ownDepth = viewportDepthTexture as unknown as (uv: unknown, level: null, texture: DepthTexture) => unknown
    depth = ownDepth(screenUV, null, new DepthTexture()) as Sampled
    depthBySamples.set(samples, depth)
  }
  return depth
}

/** A view-space point projected: clip coordinates (w <= 0 is behind the camera). */
const clipOf = (point: V3): V4 => cameraProjectionMatrix.mul(vec4(point, 1)) as unknown as V4

/** Clip coordinates as three's transmission places them: 0 to 1 across, and down from the top (WebGPU). */
const placeOf = (clip: V4): V2 => {
  const ndc = clip.xy.div(clip.w)
  return vec2(ndc.x.add(1).div(2), ndc.y.add(1).div(2).oneMinus())
}

/** Where a place is read on the viewport textures (three's getTransmissionSample, which allows for a camera's viewport). */
const texelOf = (place: V2): V2 => place.mul(viewport.zw).add(viewport.xy).div(screenSize)

/** True where a projected point is off the screen or behind the camera (rule 3). */
const offScreen = (clip: V4, place: V2): B =>
  clip.w.lessThanEqual(0).or(min(place.x, place.y).lessThan(0)).or(max(place.x, place.y).greaterThan(1))

/** The view-space depth (negative z) of the opaque scene at a texel of the viewport. */
const sceneZAt = (depth: Sampled, texel: V2): F => perspectiveDepthToViewZ(depth.sample(texel), cameraNear, cameraFar)

/** A unit vector, or zero where there is none (a pane seen exactly edge on). */
const unitOrZero = (v: V3): V3 => select(dot(v, v).greaterThan(1e-24), normalize(v), vec3(0))

/**
 * Rule 5's per-block term, as a lean in world space: what lens.ts's blockSlope gives along the glass's u and v, times
 * those directions on the pane. The tile's UVs (the glass's metric UVs over the tile, as the normal map repeats) give the
 * block, the offset from its middle and how many pixels a course covers; their screen derivatives are taken here, at the
 * top of the shader (no branch), and give u and v on the pane, exact on a flat pane.
 */
function blockLean(): V3 {
  const block = materialReference(LENS_BLOCK, 'vec4') as unknown as V4
  const tileSize = block.xy
  const tile = uv().div(tileSize).toVar()
  const dpx = dFdx(positionWorld) as unknown as V3
  const dpy = dFdy(positionWorld) as unknown as V3
  const dtx = dFdx(tile) as unknown as V2
  const dty = dFdy(tile) as unknown as V2
  // The pane's u and v directions: the screen steps of the position, solved against the screen steps of the UVs.
  const det = dtx.x.mul(dty.y).sub(dty.x.mul(dtx.y))
  const side = select(det.lessThan(0), float(-1), float(1))
  const alongU = unitOrZero(dpx.mul(dty.y).sub(dpy.mul(dtx.y)).mul(side))
  const alongV = unitOrZero(dpy.mul(dtx.x).sub(dpx.mul(dty.x)).mul(side))
  // Pixels a course covers: the tile's shorter side on the screen (lens.ts blockFade).
  const pixels = min(float(1).div(max(length(vec2(dtx.x, dty.x)), 1e-6)), float(1).div(max(length(vec2(dtx.y, dty.y)), 1e-6)))
  const ramp = clamp(pixels.sub(knobs.fadeFrom).div(max(knobs.fadeTo.sub(knobs.fadeFrom), 1e-3)), 0, 1)
  const fade = ramp.mul(ramp).mul(float(3).sub(ramp.mul(2)))
  // The block, and the offset from its middle in metres (lens.ts blockSlope).
  const cell = floor(tile)
  const offset = fract(tile).sub(0.5).mul(tileSize).toVar()
  // The pillow the map already leans by (lens.ts pillowSlope), to take out.
  const half = block.zw.mul(0.5)
  const ab = abs(offset).div(half)
  const onFace = ab.x.lessThan(1).and(ab.y.lessThan(1))
  const height = min(tileSize.x, tileSize.y).mul(PILLOW_SHARE * 2)
  const pillowLean = vec2(
    offset.x.mul(ab.y.mul(ab.y).oneMinus()).div(half.x.mul(half.x)),
    offset.y.mul(ab.x.mul(ab.x).oneMinus()).div(half.y.mul(half.y)),
  ).mul(height)
  const pillow = select(onFace, pillowLean, vec2(0))
  // The block's fixed tilt (lens.ts blockHash): its column and row as 32-bit words, through three's PCG hash.
  const seed = int(cell.x).toUint().mul(HASH_COLUMN).add(int(cell.y).toUint())
  const tilt = vec2(hash(seed), hash(seed.bitXor(HASH_FLIP))).mul(2).sub(1).mul(knobs.tilt)
  const slope = offset.mul(knobs.curvature).sub(pillow.mul(knobs.strength.blocks.mul(BLOCK_MAP_SCALE))).mul(fade).add(tilt)
  return alongU.mul(slope.x).add(alongV.mul(slope.y))
}

/**
 * The transmitted view of a lens material with this mark, as three's getIBLVolumeRefraction returns it (vec4: the
 * light through, with the Fresnel and the tint taken off, and the alpha three's opaque-drawn glass carries), but read
 * where the exit ray reaches the distance behind (rules 2, 3). Its blur is three's, from the roughness (rule 7).
 * `samples` is the target's (see sceneDepthFor).
 */
export function lensBackdrop(mark: LensMark, samples = 1): V4 {
  const sceneDepth = sceneDepthFor(samples)
  const build = Fn(() => {
    const view = normalize(cameraPosition.sub(positionWorld)).toVar()
    const geometric = normalize(normalWorldGeometry)
    const face = select(dot(geometric, view).lessThan(0), geometric.negate(), geometric).toVar()
    // The lens normal (lens.ts lensNormal): the face, leaned by the pattern's own lean times its lens strength
    // (rules 2, 6), and for blocks by the per-block term (rule 5). Frosted glass has no map: its normal is the face.
    let leaned: V3 = face
    if (mark !== 'none') {
      const shading = normalize(normalWorld)
      const along = dot(shading, face)
      const lean = shading.sub(face.mul(along)).div(max(along, 1e-3))
      leaned = leaned.add(lean.mul(knobs.strength[mark]))
    }
    if (mark === 'blocks') leaned = leaned.add(blockLean())
    const turned = normalize(leaned)
    const lensNormal = select(dot(turned, view).greaterThan(LENS_FACING_MIN), turned, face)
    // The exit ray (lens.ts exitDirection): in at the lens normal, out at the flat back face; past total reflection
    // at the back face, the ray inside goes on.
    const inside = refract(view.negate(), lensNormal, float(1).div(ior)) as unknown as V3
    const out = refract(inside, face, ior) as unknown as V3
    const exit = normalize(select(dot(out, out).greaterThan(0), out, inside))
    // Rule 3, in view space: the distance behind along the view ray from the depth at the straight-through pixel,
    // capped (the sky reads the far plane); then once more where the bent ray lands, along the exit ray.
    const pane = (positionView as unknown as V3).toVar()
    const exitView = (cameraViewMatrix.mul(vec4(exit, 0)) as unknown as V4).xyz.toVar()
    const straight = placeOf(clipOf(pane))
    const behind = clamp(length(pane).mul(sceneZAt(sceneDepth, texelOf(straight)).div(pane.z).sub(1)), 0, knobs.maxBehind)
    const firstClip = clipOf(pane.add(exitView.mul(behind)))
    const first = placeOf(firstClip)
    const landedZ = sceneZAt(sceneDepth, texelOf(first)).toVar()
    const behindThere = clamp(landedZ.sub(pane.z).div(min(exitView.z, -1e-4)), 0, knobs.maxBehind)
    const secondClip = clipOf(pane.add(exitView.mul(behindThere)))
    const second = placeOf(secondClip)
    // Something in front of the pane where the ray lands or at the pixel read, or the ray off the screen: the
    // straight-through pixel, which shows what is behind the pane (the pane is seen there). The pixel read is tested
    // too: without it a red box in front of the screen showed in blocks up to 128 px from its outline (5206, 2026-12-17).
    const readZ = sceneZAt(sceneDepth, texelOf(second))
    const inFront = landedZ.greaterThan(pane.z).or(readZ.greaterThan(pane.z))
    const fallBack = inFront.or(offScreen(firstClip, first)).or(offScreen(secondClip, second))
    const place = select(fallBack, straight, second)
    // three's sample and its blur (getTransmissionSample), front side: lens glass is front-sided.
    const lod = log2(viewport.z).mul(roughness.mul(clamp(ior.mul(2).sub(2), 0, 1)))
    const seen = textureBicubicLevel(sceneColour.sample(texelOf(place)), lod) as unknown as V4
    // The rest is getIBLVolumeRefraction's, unchanged: the tint and Beer's law over the thickness, the Fresnel off.
    const attenuation = select(
      attenuationDistance.notEqual(0),
      exp(log(attenuationColor).negate().div(attenuationDistance).negate().mul(thickness)),
      vec3(1),
    )
    const transmittance = diffuseContribution.mul(attenuation)
    const attenuated = transmittance.mul(seen.rgb)
    const fresnel = EnvironmentBRDF({ dotNV: dot(normalWorld, view).clamp(), specularColor: specularColorBlended, specularF90, roughness }) as unknown as V3
    const share = transmittance.r.add(transmittance.g, transmittance.b).div(3)
    return vec4(fresnel.oneMinus().mul(attenuated), seen.a.oneMinus().mul(share).oneMinus())
  })
  return build() as unknown as V4
}

/**
 * three's physical lighting model with the lens's backdrop for its transmission: built with transmission off, so three
 * makes none of its own, and given the lens's after three's start, as three's would be given (the backdrop, its share,
 * and the alpha it takes).
 */
export class LensLightingModel extends PhysicalLightingModel {
  readonly mark: LensMark

  constructor(mark: LensMark, flags: { clearcoat: boolean; sheen: boolean; iridescence: boolean; anisotropy: boolean; dispersion: boolean; retroreflection: boolean; diffuseRoughness: boolean }) {
    super(flags.clearcoat, flags.sheen, flags.iridescence, flags.anisotropy, false, flags.dispersion, flags.retroreflection, flags.diffuseRoughness)
    this.mark = mark
  }

  start(builder: NodeBuilder): void {
    super.start(builder)
    const context = builder.context as unknown as { backdrop: Node | null; backdropAlpha: Node | null }
    // The samples three judges the depth copy by before it exists (WebGPUUtils.getTextureSampleData).
    const backdrop = lensBackdrop(this.mark, Math.max(1, (builder.renderer as { currentSamples?: number }).currentSamples ?? 1))
    context.backdrop = backdrop
    context.backdropAlpha = transmission
    ;(diffuseColor as unknown as V4).a.mulAssign(mix(1, backdrop.a, transmission))
  }
}

/**
 * The node class the library hands out for MeshPhysicalMaterial (and the base of Bounced light's): three's own, with the
 * lens's lighting model for a material marked with LENS_MARK that is drawn through the transmission pass (SPEC v21 R4).
 * An unmarked material gets exactly three's model.
 */
export class LensPhysicalNodeMaterial extends MeshPhysicalNodeMaterial {
  setupLightingModel(): PhysicalLightingModel {
    const mark = lensMarkOf(this)
    if (mark === null || !this.useTransmission) return super.setupLightingModel()
    return new LensLightingModel(mark, {
      clearcoat: this.useClearcoat,
      sheen: this.useSheen,
      iridescence: this.useIridescence,
      anisotropy: this.useAnisotropy,
      dispersion: this.useDispersion,
      retroreflection: this.useRetroreflection,
      diffuseRoughness: this.useDiffuseRoughness,
    })
  }
}

interface LibraryLike {
  materialNodes: Map<string, unknown>
}

/**
 * Puts the lens class in a renderer's node library for MeshPhysicalMaterial, if the library still holds three's own
 * (another class there was put by someone else, and stays). Called once the renderer has started, before Bounced light
 * can take the library's classes as the ones to restore.
 */
export function installLens(renderer: object): boolean {
  const library = (renderer as { library?: LibraryLike }).library
  if (!library || library.materialNodes.get('MeshPhysicalMaterial') !== MeshPhysicalNodeMaterial) return false
  // NodeLibrary.addMaterial refuses to replace a type it has, so its map is set directly (as ddgiSystem's applyClasses).
  library.materialNodes.set('MeshPhysicalMaterial', LensPhysicalNodeMaterial)
  const samples = renderer as { currentSamples?: number }
  setLensSamples(() => String(samples.currentSamples ?? 0))
  return true
}
