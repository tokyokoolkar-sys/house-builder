// v35 traced glass (design section 1, B): the records the glass rays read, written into plain arrays with exactly the
// layouts of layout.ts. Pure: no GPU, no system state (the layer memory a caller passes in is the only thing kept).
// - Hit records, one per BVH object: what a ray hitting it shades with (its colour, maps, roughness, emissive, where its
//   vertices' shading data sits). A map still being filled keeps the layer it had (the drawn map under a late photo);
//   a picture that cannot be read gives its mean colour, flagged, and is counted: no hit is drawn flat by surprise.
// - Pane records, one per pane of the glass proxy: its tint, kind, unit and centre.
// - The shading buffer, one entry per packed vertex: uv, smooth normal, colour (the pane index for the proxy).
import { Color, DoubleSide, Matrix4, Vector2, Vector4, type BufferGeometry, type Material, type Mesh, type Object3D, type Texture } from 'three'
import { packOct16 } from 'three-mesh-bvh/src/webgpu/utils/packBVHBufferUtils.js'
import { glassInfo } from '../../../features/glass/glassMaterial'
import { GLASS_TINT_OPACITY } from '../../../features/glass/tints'
import { CATALOG_SHOWN } from '../../../features/catalog/nodeSlots'
import { textureMean } from '../albedo'
import type { TextureLayers } from './contract'
import { HIT, HIT_FLAGS, HIT_WORDS, PANE, PANE_WORDS, SHADING, SHADING_WORDS } from './layout'
import { PANE_INDEX, type ProxyPane } from './proxy'

/** The material a BVH object (a mesh, or one of its geometry groups) is drawn with (as DDGI's writeSurface finds it). */
export function materialOf(mesh: Mesh, group: number): Material | null {
  if (!Array.isArray(mesh.material)) return mesh.material ?? null
  const index = mesh.geometry.groups[group]?.materialIndex ?? 0
  return mesh.material[index] ?? mesh.material[0] ?? null
}

/** The layers each material's maps last had, kept across writes: a map still filling keeps its record's layer. */
export type LayerMemory = WeakMap<Material, { albedo: number; normal: number }>
export const layerMemory = (): LayerMemory => new WeakMap()

/** One BVH object, as its record is written. */
export interface HitSource {
  object: Object3D
  instance: number
  group: number
  /** where its geometry's vertex 0 sits in the shading buffer (vertices) */
  shadingOffset: number
  /** the glass proxy (its flag bit, sides both, no maps) */
  proxy?: boolean
}

/**
 * What a hit record holds: 'textured' (its maps' layers, or none), 'held' (a map still filling kept its previous layer),
 * 'flat' (an albedo map that cannot be read, or is still filling with no layer before it: its mean colour, flagged).
 */
export type HitOutcome = 'textured' | 'held' | 'flat'

type Views = { f32: Float32Array; u32: Uint32Array; i32: Int32Array }
const viewCache = new WeakMap<ArrayBufferLike, Views>()
function viewsOf(target: Float32Array | Uint32Array): Views {
  let views = viewCache.get(target.buffer)
  if (!views) {
    views = { f32: new Float32Array(target.buffer), u32: new Uint32Array(target.buffer), i32: new Int32Array(target.buffer) }
    viewCache.set(target.buffer, views)
  }
  return views
}

type Lit = Material & {
  color?: Color
  map?: Texture | null
  normalMap?: Texture | null
  normalScale?: Vector2
  roughness?: number
  metalness?: number
  emissive?: Color
  emissiveIntensity?: number
  vertexColors?: boolean
}

const _colour = new Color()
const _instanceColour = new Color()
const _mean = new Color()
const _uvRepeat = new Vector2()
const _uvOffset = new Vector2()
const _instanceMatrix = new Matrix4()
type InstancedLike = Mesh & {
  isInstancedMesh?: boolean
  instanceColor?: unknown
  getColorAt?(index: number, colour: Color): void
  getMatrixAt?(index: number, m: Matrix4): void
}

/** A map's uv transform as three applies it with no rotation (Matrix3.setUvTransform): repeat, then the offset with the centre. */
function uvTransform(texture: Texture, repeat: Vector2, offset: Vector2) {
  repeat.copy(texture.repeat)
  offset.set(texture.offset.x + texture.center.x * (1 - texture.repeat.x), texture.offset.y + texture.center.y * (1 - texture.repeat.y))
}

/** A map's layer for this write: its own once it has landed; while it fills, the one the record had; -1 when none. */
type LayerUse = { layer: number; held: boolean; unreadable: boolean }
const NO_LAYER: LayerUse = { layer: -1, held: false, unreadable: false }
function layerFor(texture: Texture | null | undefined, slot: 'albedo' | 'normal', layers: TextureLayers, before: number | undefined): LayerUse {
  if (!texture) return { layer: -1, held: false, unreadable: false }
  const layer = layers.layerOf(texture, slot)
  if (layer >= 0) return { layer, held: false, unreadable: false }
  if (!layers.readable(texture)) return { layer: -1, held: false, unreadable: true }
  return before !== undefined && before >= 0 ? { layer: before, held: true, unreadable: false } : { layer: -1, held: false, unreadable: true }
}

/**
 * One hit record (layout.ts HIT, HIT_WORDS words from `offset`): the material's colour (linear) times the instance's,
 * the sides as DDGI's writeSurface has them, the maps' layers (`layers`; a map still filling keeps the layer `memory`
 * has for the material), the colour map's uv transform (the normal map's too), roughness, metalness, emissive and the
 * shading offset. An albedo map that cannot be read takes its mean colour (albedo.ts) and the fallback flag.
 */
export function writeHitRecord(target: Float32Array, offset: number, hit: HitSource, layers: TextureLayers, memory: LayerMemory): HitOutcome {
  const { f32, u32, i32 } = viewsOf(target)
  const at = target.byteOffset / 4 + offset
  f32.fill(0, at, at + HIT_WORDS)
  const mesh = hit.object as InstancedLike
  if (hit.proxy) {
    f32.fill(1, at + HIT.albedo, at + HIT.albedo + 3)
    u32[at + HIT.flags] = 1 | HIT_FLAGS.proxy
    i32[at + HIT.albedoLayer] = -1
    i32[at + HIT.normalLayer] = -1
    f32[at + HIT.normalScale] = 1
    f32[at + HIT.normalScale + 1] = 1
    f32[at + HIT.repeat] = 1
    f32[at + HIT.repeat + 1] = 1
    u32[at + HIT.shadingOffset] = hit.shadingOffset
    return 'textured'
  }
  const material = materialOf(mesh, hit.group) as Lit | null
  _colour.setRGB(1, 1, 1)
  if (material?.color) _colour.copy(material.color)
  let determinant = mesh.matrixWorld.determinant()
  if (mesh.isInstancedMesh) {
    if (mesh.instanceColor && mesh.getColorAt) {
      mesh.getColorAt(hit.instance, _instanceColour)
      _colour.multiply(_instanceColour)
    }
    if (mesh.getMatrixAt) {
      mesh.getMatrixAt(hit.instance, _instanceMatrix)
      determinant *= _instanceMatrix.determinant()
    }
  }
  const sides = material?.side === DoubleSide ? 1 : determinant < 0 ? 2 : 0
  const colours = !!material?.vertexColors && !!mesh.geometry.getAttribute('color')
  u32[at + HIT.flags] = sides | (colours ? HIT_FLAGS.vertexColours : 0)

  const before = material ? memory.get(material) : undefined
  // v40: a catalog texture is seen in its mean, as Bounced light sees it (SPEC v40 rule 7): its maps' scale and turn
  // are in the material's nodes, which the records do not read, and its maps take no layers.
  const catalog = material?.userData[CATALOG_SHOWN] === true
  const albedo = catalog ? NO_LAYER : layerFor(material?.map, 'albedo', layers, before?.albedo)
  const normal = catalog ? NO_LAYER : layerFor(material?.normalMap, 'normal', layers, before?.normal)
  let outcome: HitOutcome = albedo.held || normal.held ? 'held' : 'textured'
  if ((catalog || albedo.unreadable) && material?.map) {
    const mean = textureMean(material.map)
    if (mean) _colour.multiply(_mean.setRGB(mean[0], mean[1], mean[2]))
    f32[at + HIT.meanFallback] = 1
    outcome = 'flat'
  }
  if (material && (albedo.layer >= 0 || normal.layer >= 0)) {
    memory.set(material, { albedo: albedo.layer >= 0 ? albedo.layer : (before?.albedo ?? -1), normal: normal.layer >= 0 ? normal.layer : (before?.normal ?? -1) })
  }
  f32[at + HIT.albedo] = _colour.r
  f32[at + HIT.albedo + 1] = _colour.g
  f32[at + HIT.albedo + 2] = _colour.b
  i32[at + HIT.albedoLayer] = albedo.layer
  i32[at + HIT.normalLayer] = normal.layer
  f32[at + HIT.normalScale] = material?.normalMap && material.normalScale ? material.normalScale.x : 1
  f32[at + HIT.normalScale + 1] = material?.normalMap && material.normalScale ? material.normalScale.y : 1
  const transformed = material?.map ?? material?.normalMap ?? null
  const repeat = _uvRepeat.set(1, 1)
  _uvOffset.set(0, 0)
  if (transformed) uvTransform(transformed, repeat, _uvOffset)
  f32[at + HIT.repeat] = repeat.x
  f32[at + HIT.repeat + 1] = repeat.y
  f32[at + HIT.offset] = _uvOffset.x
  f32[at + HIT.offset + 1] = _uvOffset.y
  f32[at + HIT.roughness] = material?.roughness ?? 1
  f32[at + HIT.metalness] = material?.metalness ?? 0
  u32[at + HIT.shadingOffset] = hit.shadingOffset
  if (material?.emissive) {
    const intensity = material.emissiveIntensity ?? 1
    f32[at + HIT.emissive] = material.emissive.r * intensity
    f32[at + HIT.emissive + 1] = material.emissive.g * intensity
    f32[at + HIT.emissive + 2] = material.emissive.b * intensity
  }
  return outcome
}

/**
 * One pane record (layout.ts PANE, PANE_WORDS words from `offset`): its material's tint (linear) and the pane's kind;
 * one pane's opacity for the glass's tint (GLASS_TINT_OPACITY: a unit's material blends several to one), its unit's
 * glass, depth and id; its z in the unit, half depth and roughness; its centre. A pane without unit data is a one-pane
 * unit of its own depth.
 */
export function writePaneRecord(target: Float32Array, offset: number, pane: ProxyPane) {
  const { f32, u32 } = viewsOf(target)
  const at = target.byteOffset / 4 + offset
  f32.fill(0, at, at + PANE_WORDS)
  const material = pane.material as Lit
  const glass = glassInfo(pane.material)
  const tint = material.color ?? _colour.setRGB(1, 1, 1)
  f32[at + PANE.tint] = tint.r
  f32[at + PANE.tint + 1] = tint.g
  f32[at + PANE.tint + 2] = tint.b
  u32[at + PANE.kind] = pane.kind
  f32[at + PANE.opacity] = glass ? GLASS_TINT_OPACITY[glass.tint] : pane.material.opacity
  f32[at + PANE.glass] = pane.unit?.glass ?? 2 * pane.half
  f32[at + PANE.depth] = pane.unit?.depth ?? 2 * pane.half
  u32[at + PANE.unitId] = pane.unitId
  f32[at + PANE.z] = pane.unit?.z ?? 0
  f32[at + PANE.half] = pane.half
  f32[at + PANE.roughness] = material.roughness ?? 0
  pane.centre.toArray(f32, at + PANE.centre)
}

const _normal = new Vector4()

/** rgba8 unorm (unpack4x8unorm: x the low byte) of a colour in 0..1 */
const packColour = (r: number, g: number, b: number, a: number): number => {
  const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255)
  return (byte(r) | (byte(g) << 8) | (byte(b) << 16) | (byte(a) << 24)) >>> 0
}
const WHITE = 0xffffffff

/**
 * The shading entries of one packed geometry (layout.ts SHADING), its vertices from range.vertexStart in order (as
 * three-mesh-bvh packs them, so a hit's vertex index reads entry `offset + index`), from vertex `offset` of `target`:
 * uv (0 when none), the normal in three-mesh-bvh's oct16 (object space, as the geometry has it), and the vertex colour
 * (white when none), or for the glass proxy (its PANE_INDEX attribute) the pane index.
 */
export function packShading(target: Uint32Array, offset: number, geometry: BufferGeometry, range: { vertexStart: number; vertexCount: number }) {
  const { f32, u32 } = viewsOf(target)
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  const colour = geometry.getAttribute('color')
  const pane = geometry.getAttribute(PANE_INDEX)
  const start = target.byteOffset / 4
  for (let i = 0; i < range.vertexCount; i++) {
    const vertex = range.vertexStart + i
    const at = start + (offset + i) * SHADING_WORDS
    f32[at + SHADING.uvX] = uv ? uv.getX(vertex) : 0
    f32[at + SHADING.uvY] = uv ? uv.getY(vertex) : 0
    u32[at + SHADING.normal] = normal ? packOct16(_normal.set(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex), 1)) : packOct16(_normal.set(0, 0, 1, 1))
    if (pane) u32[at + SHADING.paneIndex] = pane.getX(vertex)
    else if (colour) {
      const alpha = colour.itemSize > 3 ? colour.getW(vertex) : 1
      u32[at + SHADING.colour] = packColour(colour.getX(vertex), colour.getY(vertex), colour.getZ(vertex), alpha)
    }
    else u32[at + SHADING.colour] = WHITE
  }
}
