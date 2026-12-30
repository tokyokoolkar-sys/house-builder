// v35 traced glass (SPEC v35 rules 3, 4, 7, 8; design C, E): the traced pane's output, the GlassOutput the physical
// class hook passes a marked clear glass material's output through. Per pixel of a unit's camera-side outer pane: a
// reflection (Schlick) and the view through the unit (its exit point shifted by the unit's glass and air in one step),
// each one path on the glass view (traceCasts.ts). An opaque hit that is in the frame and seen from the camera through
// nothing but glass takes the screen's own colour; any other is shaded as the screen lights it (C): its albedo and
// normal layers at the ray cone's mip, the sun through a shadow ray, DDGI's lamps, the probes with their reach fade,
// the environment's reflection with DDGI's occlusion, a GGX sun highlight. Misses see the sky as today's glass does.
//
// Exactly \`base\` while glassUniforms.share is 0 and for every pane that is not traced (If, never mix: rule 7), so a
// marked material draws as before until the switch, and nothing of the trace can leak into it.
import { Vector3, Vector4, type Texture } from 'three'
import {
  abs,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  Continue,
  cross,
  Discard,
  dot,
  float,
  Fn,
  frontFacing,
  If,
  instanceIndex,
  int,
  log2,
  Loop,
  luminance,
  materialEnvIntensity,
  max,
  mix,
  modelWorldMatrix,
  normalize,
  normalWorld,
  PI,
  pmremTexture,
  positionWorld,
  reflect,
  renderGroup,
  screenSize,
  select,
  sqrt,
  texture,
  uint,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
  viewportTexture,
} from 'three/tsl'
import type { Node, NodeBuilder, UniformNode } from 'three/webgpu'
import { volumeIrradiance, volumeReach } from '../DDGIVolume'
import { MAX_LAMPS } from '../ddgiKernels'
import { glassUniforms, type GlassHost, type GlassOutput, type GlassViews, type TextureLayers } from './contract'
import { CONE_COS_FLOOR, EDGE_COS, GLASS_F0, OUTER_TOLERANCE, REFLECTION_BLUR } from './glassMath'
import { LAYER_SIZE } from './textureLayers'
import { glassCasts, HAIR, PATH, STEP, type GlassCasts } from './traceCasts'
import { PANE_TRACED } from './unitData'

/** glassUniforms.mode's views (design E): the debug hook sets them */
export const GLASS_MODE = {
  /** the traced look: the screen's colour where a hit is on it, shaded hits elsewhere */
  hybrid: 0,
  /** every hit shaded, the screen never used (how "no plainer than the screen" is measured, against hybrid) */
  traced: 1,
  /** which source each path took: red the screen, green a shaded hit, blue the sky */
  colours: 2,
  /** the reflection is today's sky; only the view through is traced */
  refraction: 3,
} as const

/** first hits a path may take: the reflection, and the view through (glass it crosses costs one each) */
export const REFLECTION_CASTS = 2
export const REFRACTION_CASTS = 4
/** v57: from the near face it first crosses its own unit, of a Triple the five faces behind that one, and then meets the frame */
const AGAIN_CASTS = 6
/** the reflection ray starts this far off the pane (m) */
const REFLECTION_LIFT = 0.003
/** a shadow or visibility ray starts this far off its hit (m) */
const SHADOW_LIFT = 0.02
const SEEN_LIFT = 0.01
/** a hit nearer the frame's edge than this (px) is shaded, not taken from the screen */
const SCREEN_MARGIN = 2
/** a hit turned further from the camera than this cosine is shaded (the screen shows its other side, or nothing) */
const FACING_CAMERA = 0.05
/** how far past its last point a view-through ray that left the lot below the horizon is projected to the screen (m) */
const FAR_GROUND = 500
/** the roughness a crossed traced unit's reflection of the sky is read at */
const CROSSING_ROUGHNESS = 0.05
/** as ddgiEnvironment's: the sky's light below which the reflections' occlusion ratio stops */
const SKY_FLOOR = 1e-4

/** The traced output with the debug hook (P4 holds it in glassOutput.current). */
export interface TracedGlassOutput extends GlassOutput {
  /** glassUniforms.mode (GLASS_MODE), for the debug hook and the gates */
  setMode(mode: number): void
  readonly mode: number
  /** stops following the layers' arrays (after the output is no longer used) */
  dispose(): void
}

let made = 0

type V3 = Node<'vec3'>
type F = Node<'float'>

/**
 * The traced glass's output for \`host\`'s BVH and \`layers\`' maps. Every shader it builds binds the glass views live at
 * its build (host.views(); with none, the very \`base\`: mark materials once views() is non-null, and follow a new
 * views object with a new output, whose token makes the marked shaders build again). Its nodes are shared by every
 * shader it builds: one screen copy a frame, one uniform update a frame, the layers' arrays followed as they grow.
 */
export function makeGlassOutput(host: GlassHost, layers: TextureLayers): TracedGlassOutput {
  const token = `tracedGlass-${++made}`
  const u = host.uniforms
  const shared = <T,>(node: T) => (node as T & { setGroup(group: unknown): T }).setGroup(renderGroup)
  // One texture node per array: a deeper array after growth becomes its value (P2: the pipeline stays).
  const albedoMaps = texture(layers.albedo)
  const normalMaps = texture(layers.normal)
  const unsubscribe = layers.onChange(() => {
    if (albedoMaps.value !== layers.albedo) albedoMaps.value = layers.albedo
    if (normalMaps.value !== layers.normal) normalMaps.value = layers.normal
  })
  // DDGI's lamps, copied each render into a uniform array (the storage budget), and the sun, in the render group.
  const lampSlots = Array.from({ length: MAX_LAMPS * 2 }, () => new Vector4())
  const lamps = uniformArray(lampSlots, 'vec4').onRenderUpdate(() => {
    const data = host.lampData
    lampSlots.forEach((slot, i) => slot.fromArray(data, i * 4))
  }) as unknown as Node
  const lampCount = shared(uniform(0, 'uint')).onRenderUpdate(() => u.lampCount.value) as unknown as UniformNode<'uint', number>
  const toSun = shared(uniform(new Vector3(0, 1, 0))).onRenderUpdate(() => u.toSun.value) as unknown as V3
  const sunRadiance = shared(uniform(new Vector3())).onRenderUpdate(() => u.sunRadiance.value) as unknown as V3
  // The pane a draw shows: its first pane in the live proxy (an instanced railing's instance i is that plus i).
  const paneIndex = uniform(-1, 'int').onObjectUpdate(({ object }) => (object ? host.paneIndex(object) : -1)) as unknown as Node<'int'>
  const castsOf = new WeakMap<GlassViews, { casts: GlassCasts; screenUv: Node<'vec2'>; screen: Node<'vec4'> }>()
  const castsFor = (views: GlassViews) => {
    let entry = castsOf.get(views)
    if (!entry) {
      // The traced glass's own screen copy (design C), one node for every shader: copied once a frame, at the first
      // traced pane drawn, so it holds what was drawn before the glass.
      const screenUv = vec2(0.5).toVar('glass_screenUv') as unknown as Node<'vec2'>
      entry = { casts: glassCasts(views, lamps), screenUv, screen: viewportTexture(screenUv, float(0)) as unknown as Node<'vec4'> }
      castsOf.set(views, entry)
    }
    return entry
  }

  function output(builder: NodeBuilder, base: Node): Node {
    const views = host.views()
    if (!views) return base
    const { casts: c, screenUv, screen } = castsFor(views)
    const environment = ((builder as unknown as { scene?: { environment?: Texture | null } }).scene?.environment ?? null) as Texture | null
    const sky = (direction: V3, level: F | number): V3 =>
      (environment ? pmremTexture(environment, direction, typeof level === 'number' ? float(level) : level) : vec3(0)) as unknown as V3
    const instanced = (builder as unknown as { object?: { isInstancedMesh?: boolean } }).object?.isInstancedMesh === true
    const mode = glassUniforms.mode
    const envIntensity = materialEnvIntensity as unknown as F

    /** A shaded hit (design C), from the path outputs: what leaves it back along \`direction\`. */
    const shadeHit = (direction: V3, cone: F, blur: F): V3 => {
      const p = c.path
      const facing = abs(dot(p.geometric, direction))
      const texels = cone.mul(p.surface.z).mul(LAYER_SIZE).div(max(facing, CONE_COS_FLOOR))
      const lod = max(log2(max(texels, 1e-8)).add(blur), 0).toVar()
      const albedo = p.albedo.xyz.toVar()
      const albedoLayer = int(p.layers.x)
      If(albedoLayer.greaterThanEqual(0), () => {
        albedo.mulAssign(albedoMaps.sample(p.uv).depth(albedoLayer).level(lod).rgb)
      })
      const normal = p.normal.toVar()
      const normalLayer = int(p.layers.y)
      If(normalLayer.greaterThanEqual(0).and(dot(p.tangent, p.tangent).greaterThan(1e-12)), () => {
        const texel = normalMaps.sample(p.uv).depth(normalLayer).level(lod).xyz.mul(2).sub(1)
        const t = normalize(p.tangent.sub(p.normal.mul(dot(p.normal, p.tangent)))).toVar()
        const b = cross(p.normal, t).toVar()
        b.mulAssign(select(dot(b, p.bitangent).lessThan(0), float(-1), float(1)))
        normal.assign(normalize(t.mul(texel.x.mul(p.layers.z)).add(b.mul(texel.y.mul(p.layers.w))).add(p.normal.mul(texel.z))))
      })
      const v = direction.negate()
      const roughness = clamp(p.surface.x, 0.05, 1)
      const metalness = p.surface.y
      const diffuse = albedo.mul(float(1).sub(metalness))
      const f0 = mix(vec3(GLASS_F0), albedo, metalness)
      // the sun through one shadow ray (glass casts no shadow: opaqueAnyHit)
      const sun = vec3(0).toVar()
      const nl = dot(normal, toSun)
      If(nl.greaterThan(0).and(max(sunRadiance.x, max(sunRadiance.y, sunRadiance.z)).greaterThan(0)), () => {
        const visible = c.sunSeen({ point: p.point.add(p.geometric.mul(SHADOW_LIFT)), toSun }).toVar()
        If(visible, () => {
          sun.assign(sunRadiance.mul(nl))
        })
      })
      const lamp = c.lampLight({ point: p.point, normal, lampCount }) as unknown as V3
      // the probes with their reach fade, the open sky past it (ddgiEnvironment's rule), and its reflection occlusion
      const reach = volumeReach(host.volume, p.point).toVar()
      const probes = volumeIrradiance(host.volume, p.point, normal, v).toVar()
      const open = sky(normal, 1).mul(Math.PI).mul(u.skyIntensity).toVar()
      const ambient = sky(normal, 1).mul(Math.PI).mul(envIntensity)
      const on = u.probeShare.greaterThan(0)
      const indirect = select(on, mix(ambient, mix(open, probes, reach), u.probeShare), ambient)
      const ratio = clamp(luminance(probes).div(max(luminance(open), SKY_FLOOR)), 0, 1)
      const occlusion = select(on, mix(float(1), ratio, u.reflectionOcclusion.mul(u.probeShare).mul(reach)), float(1))
      const nv = max(dot(normal, v), 1e-4)
      const fresnel = f0.add(max(vec3(float(1).sub(roughness)), f0).sub(f0).mul(float(1).sub(nv).pow(5)))
      const reflection = fresnel.mul(sky(reflect(direction, normal), roughness)).mul(envIntensity).mul(occlusion)
      const highlight = ggx(normal, v, toSun, roughness, f0).mul(sun)
      return p.emissive.add(diffuse.div(PI).mul(sun.add(lamp).add(indirect))).add(reflection).add(highlight) as unknown as V3
    }

    return Fn(() => {
      const result = vec4(base as never).toVar()
      const pane = (instanced ? paneIndex.add(int(instanceIndex)) : paneIndex).toVar()
      If(glassUniforms.share.greaterThan(0).and(pane.greaterThanEqual(0)), () => {
        const kind = c.readPane({ pane: uint(pane) }).toVar()
        If(kind.equal(PANE_TRACED), () => {
          const { shape, extra, tint, unit } = c.pane
          const toCamera = cameraPosition.sub(positionWorld).toVar()
          const v = normalize(toCamera).toVar()
          const facing = normalize(normalWorld).toVar()
          const n = select(dot(facing, v).greaterThanEqual(0), facing, facing.negate()).toVar()
          // Only the unit's camera-side outer pane draws, on its camera-facing side (rule 4).
          const axis = column(modelWorldMatrix, 2).xyz
          const side = select(dot(axis, toCamera).greaterThanEqual(0), float(1), float(-1))
          const outer = shape.w.mul(side).add(extra.x).greaterThanEqual(shape.z.mul(0.5).sub(OUTER_TOLERANCE))
          If(outer.not().or(frontFacing.not()), () => {
            Discard()
          })
          const d = v.negate().toVar()
          const fresnel = schlick(dot(n, v)).toVar()
          const roughness = extra.y
          const exit = c.glassExit({ p: positionWorld, d, n, glass: shape.y, depth: shape.z }).toVar()
          const toPane = toCamera.length().toVar()
          // the ray cone's spread a pixel (glassMath.coneSpread from the projection: 1 / tan(fov / 2) is its [1][1])
          const spread = float(2).div(column(cameraProjectionMatrix, 1).y.mul(screenSize.y)).toVar()
          const margin = vec2(SCREEN_MARGIN).div(screenSize)
          const colour = vec3(0).toVar()
          // Two paths, one loop, so the shading is in the shader once: 0 the reflection, 1 the view through the unit. v57: 2 is that view
          // again from the near face, for the few pixels along the frame where the far one lies inside it (glassMath.glassStart).
          const again = float(0).toVar()
          Loop(3, ({ i }: { i: Node<'int'> }) => {
            If(i.equal(2).and(again.equal(0)), () => {
              Continue()
            })
            const reflected = i.equal(0)
            If(reflected.and(mode.equal(GLASS_MODE.refraction)), () => {
              colour.addAssign(sky(reflect(d, n), roughness).mul(envIntensity).mul(fresnel))
              Continue()
            })
            const direction = select(reflected, reflect(d, n), d).toVar()
            const back = shape.z.div(max(abs(dot(d, n)), EDGE_COS))
            const ahead = select(i.equal(2), float(HAIR).sub(back), float(STEP))
            const origin = select(reflected, positionWorld.add(n.mul(REFLECTION_LIFT)), exit.add(d.mul(ahead)))
            const maxCasts = select(reflected, uint(REFLECTION_CASTS), select(i.equal(2), uint(AGAIN_CASTS), uint(REFRACTION_CASTS)))
            const weight = select(reflected, fresnel, float(1).sub(fresnel).mul(float(1).sub(shape.x)))
            const found = c.castPath({ origin, direction, maxCasts, skipUnit: unit }).toVar()
            const p = c.path
            If(found.equal(PATH.black), () => {
              If(i.equal(1), () => {
                again.assign(1)
                Continue()
              })
            })
            const light = vec3(0).toVar()
            // the sky off the traced units it crossed, and their veils
            If(luminance(p.skyWeight).greaterThan(0), () => {
              light.addAssign(p.skyWeight.mul(sky(towards(p.skyDirection, direction), CROSSING_ROUGHNESS)).mul(envIntensity))
            })
            If(luminance(p.veilWeight).greaterThan(0), () => {
              light.addAssign(p.veilWeight.mul(sky(towards(p.veilDirection, direction), 1)).mul(envIntensity))
            })
            If(found.equal(PATH.sky), () => {
              // a reflection sees the environment as today's glass reflects it; the view through, the sky as it is drawn
              // beside the pane: at full strength, less what the map's sky was multiplied by (v50)
              const drawnSky = (towards: V3) => sky(towards, 0).mul(u.skyIntensity).div(u.skyTint)
              const seenSky = select(reflected, sky(direction, roughness).mul(envIntensity), drawnSky(direction)).toVar()
              // The view through, dipping below the horizon, left the BVH's ground (the lot) but not the drawn one (the
              // far ground planes draw no shadow, so they are not in the BVH): take the screen where the ray's far
              // point is in the frame, else the horizon's sky, never the environment's lower half.
              If(reflected.not().and(direction.y.lessThan(0)), () => {
                const far = exit.add(direction.mul(FAR_GROUND))
                const farClip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(far, 1))).toVar()
                const farNdc = farClip.xy.div(max(abs(farClip.w), 1e-6))
                screenUv.assign(vec2(farNdc.x.mul(0.5).add(0.5), farNdc.y.mul(-0.5).add(0.5)))
                const farInFrame = farClip.w
                  .greaterThan(0)
                  .and(screenUv.x.greaterThanEqual(margin.x))
                  .and(screenUv.y.greaterThanEqual(margin.y))
                  .and(screenUv.x.lessThanEqual(float(1).sub(margin.x)))
                  .and(screenUv.y.lessThanEqual(float(1).sub(margin.y)))
                If(mode.notEqual(GLASS_MODE.traced).and(farInFrame), () => {
                  seenSky.assign(screen.rgb)
                }).Else(() => {
                  seenSky.assign(drawnSky(normalize(vec3(direction.x, 1e-4, direction.z))))
                })
              })
              light.addAssign(p.thru.mul(select(mode.equal(GLASS_MODE.colours), vec3(0, 0, 1), seenSky)))
            })
            If(found.equal(PATH.hit), () => {
              // The screen's colour where the hit is in the frame, faces the camera and nothing opaque hides it.
              const point = p.point
              const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(point, 1))).toVar()
              const ndc = clip.xy.div(max(abs(clip.w), 1e-6))
              screenUv.assign(vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5)))
              const inFrame = clip.w
                .greaterThan(0)
                .and(screenUv.x.greaterThanEqual(margin.x))
                .and(screenUv.y.greaterThanEqual(margin.y))
                .and(screenUv.x.lessThanEqual(float(1).sub(margin.x)))
                .and(screenUv.y.lessThanEqual(float(1).sub(margin.y)))
              const facesCamera = dot(p.geometric, normalize(cameraPosition.sub(point))).greaterThan(FACING_CAMERA)
              const onScreen = float(0).toVar()
              If(mode.notEqual(GLASS_MODE.traced).and(inFrame).and(facesCamera), () => {
                const seen = c.seen({ start: point.add(p.geometric.mul(SEEN_LIFT)), eye: cameraPosition }).toVar()
                If(seen, () => {
                  onScreen.assign(1)
                })
              })
              const surface = vec3(0).toVar()
              If(onScreen.greaterThan(0), () => {
                surface.assign(select(mode.equal(GLASS_MODE.colours), vec3(1, 0, 0), screen.rgb))
              }).Else(() => {
                // the cone runs from the camera to the pane, then the path's length: flat glass does not widen it
                const cone = spread.mul(toPane.add(p.albedo.w))
                const blur = select(reflected, log2(float(1).add(roughness.mul(REFLECTION_BLUR).mul(p.albedo.w))), float(0))
                surface.assign(select(mode.equal(GLASS_MODE.colours), vec3(0, 1, 0), shadeHit(direction, cone, blur)))
              })
              light.addAssign(p.thru.mul(surface))
            })
            colour.addAssign(light.mul(weight))
          })
          // the unit's own tint, lit by the sky round its normal (today's veil)
          const veil = sky(n, 1).mul(envIntensity)
          colour.addAssign(float(1).sub(fresnel).mul(shape.x).mul(tint).mul(veil))
          result.assign(vec4(colour, 1))
        })
      })
      return result
    })() as unknown as Node
  }

  return {
    token,
    output,
    setMode(mode: number) {
      glassUniforms.mode.value = mode
    },
    get mode() {
      return glassUniforms.mode.value
    },
    dispose() {
      unsubscribe()
    },
  }
}

/** a matrix node's column (WGSL m[i]), which three's typings leave out */
const column = (matrix: unknown, i: number) => (matrix as { element(index: number): ReturnType<typeof vec4> }).element(i)

/** glassMath.schlick in TSL */
function schlick(cosine: F): F {
  return float(GLASS_F0).add(float(1 - GLASS_F0).mul(float(1).sub(clamp(cosine, 0, 1)).pow(5))) as unknown as F
}

/** a summed direction made unit, or the fallback where the sum cancelled out */
function towards(sum: V3, fallback: V3): V3 {
  return select(dot(sum, sum).greaterThan(1e-12), normalize(sum), fallback) as unknown as V3
}

/** The GGX specular lobe for one light (D x V x F, before the light's irradiance): the sun's highlight. */
function ggx(n: V3, v: V3, l: V3, roughness: F, f0: V3): V3 {
  const h = normalize(v.add(l))
  const a = roughness.mul(roughness)
  const a2 = a.mul(a)
  const nh = max(dot(n, h), 0)
  const nl = max(dot(n, l), 1e-4)
  const nv = max(dot(n, v), 1e-4)
  const vh = max(dot(v, h), 0)
  const lobe = nh.mul(nh).mul(a2.sub(1)).add(1)
  const distribution = a2.div(max(lobe.mul(lobe).mul(Math.PI), 1e-8))
  const one = float(1).sub(a2)
  const visibility = float(0.5).div(max(nl.mul(sqrt(nv.mul(nv).mul(one).add(a2))).add(nv.mul(sqrt(nl.mul(nl).mul(one).add(a2)))), 1e-6))
  const fresnel = f0.add(vec3(1).sub(f0).mul(float(1).sub(vh).pow(5)))
  return fresnel.mul(distribution.mul(visibility)) as unknown as V3
}
