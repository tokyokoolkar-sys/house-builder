// One material per (family, kind, resolved colour, look), shared by every object that wears it:
// the kind's pattern, tinted by the colour. Never made per render. v40: and per catalog texture (id, scale, turn).
import { Color, DoubleSide, FrontSide, MeshStandardMaterial, type Material, type Texture, type Vector2 } from 'three'
import { resolveColor, type FinishFamily } from '../../core/finishes'
import { currentLook, onLookChange } from '../../core/look'
import { currentPhoto, usePhotoStore } from '../../core/photo'
import type { CatalogTexture, Finish } from '../../core/types'
import { rendererChoice } from '../../scene/renderer'
import { stir } from '../../scene/rest'
import { catalogEntry, type CatalogEntry } from '../catalog/catalogList'
import { catalogDrawn, catalogFailed, catalogMaps, catalogReady, catalogStandIns, onCatalogChange, onCatalogRelease, watchCatalog, type CatalogMaps } from '../catalog/catalogMaps'
import { textureRepeat } from '../catalog/catalogRules'
import { CATALOG_SHOWN, catalogNodes, copyNodeSlots, HEX_MARK, initNodeSlots, NODE_SLOTS, UV_KEYS } from '../catalog/nodeSlots'
import { HEX_TURN, hexBeforeCompile, SURFACE_UNIT, variedBeforeCompile } from '../textures/hexGL'
import { hexDefault, hexTiled } from '../textures/hexRules'
import { newSurface } from './newLook'
import { finishNormalMap } from './normalMaps'
import { patternFor } from './patterns'
import { photoKind, photoMaps, share } from './photo'
import { finishTexture } from './textures'

/** roughness, metalness; kinds not listed are matte (0.9, 0) */
const SURFACE: Record<FinishFamily, Record<string, [number, number]>> = {
  wall: { plaster: [0.92, 0], brick: [0.95, 0], wood: [0.85, 0], stone: [0.9, 0], concrete: [0.93, 0] },
  floor: { carpet: [1, 0] },
  roof: { metal: [0.45, 0.1], membrane: [0.95, 0], shingle: [0.9, 0], clayTile: [0.85, 0] },
  // Lighter and less metallic than true steel: the scene has no environment map to reflect.
  trim: { painted: [0.85, 0], wood: [0.85, 0], metal: [0.45, 0.1] },
  stair: { wood: [0.9, 0], concrete: [0.95, 0], metal: [0.45, 0.1] },
}

const GLOW = 0.45
/** close enough to the sRGB curve to undo a pattern's headroom */
const SRGB_GAMMA = 2.2

/** How a surface is shown, beyond what it is made of. */
export interface Look {
  /** metres one UV unit covers; 1 where UVs are in metres */
  unit?: number
  /** a colour the surface glows in (selected, or invalid) */
  glow?: string
  /** draws in this colour instead of the finish's own (the red of an invalid edit) */
  tint?: string
  /** below 1: translucent, and not written to the depth buffer */
  opacity?: number
  /** v55: translucent and in the depth all the same: a thing of many parts, seen through as one */
  inDepth?: boolean
  doubleSided?: boolean
  /** leaves the pattern out: a membrane on a pitched roof draws plain */
  plain?: boolean
  /** roughness and metalness instead of the kind's own (window and door metal is shinier, as in v5) */
  surface?: readonly [number, number]
}

const cache = new Map<string, MeshStandardMaterial>()

/** What a cached material was made with: the Classic values the look goes back to, and what New may change. */
interface Variant {
  material: MeshStandardMaterial
  family: FinishFamily
  kind: string
  unit: number
  /** drawn plain: no normal map */
  plain: boolean
  /** plain, tinted, or with its own roughness and metalness: New leaves those as they are */
  keepsSurface: boolean
  /** v40: drawn tinted (an invalid edit), so never textured (catalogShapeCopy) */
  tinted: boolean
  /** v40: drawn glowing (selected): takes a texture already here at once (paintCatalog) */
  glow: boolean
  classic: { roughness: number; metalness: number; normalScale: Vector2 }
  /**
   * v31: a patterned, untinted material of a kind with photo maps. What it is drawn with without them (its drawn map
   * and colour, the pattern's headroom included), the finish's own colour (linear), whether the photo is in its slots
   * now, and the one callback its maps' arrival calls.
   */
  photo?: { drawnMap: Texture | null; drawnColor: Color; finishColor: Color; shown: boolean; arrived: () => void }
  /** v40: a finish with a Poly Haven texture (SPEC v40 rules 5-6), unless it is drawn tinted */
  catalog?: CatalogVariant
}

/**
 * What a textured finish's material is drawn with. 'kind': its kind in its colour (Classic, an id the list does not
 * hold, beyond the cap, a failed download); 'standIns': the texture's shape, flat in its mean colour, until its maps
 * arrive; 'maps': the texture.
 */
interface CatalogVariant {
  texture: CatalogTexture
  /** the kind's map and colour, which 'kind' draws */
  drawnMap: Texture | null
  drawnColor: Color
  shown: 'kind' | 'standIns' | 'maps'
  /** the id's maps once taken (kept while the look is Classic, so New takes them back at once) */
  maps: CatalogMaps | null
  /** WebGL: this material's own Textures on the maps' sources, at its scale and turn */
  own: Texture[]
  arrived: () => void
}

const variants = new Map<MeshStandardMaterial, Variant>()
let watching = false
let watchingCatalog = false

/**
 * Subscribes, once, to the drawn look and the photo setting: every cached material then switches in place. A change
 * of the setting alone only swaps the photo maps in or out, with no rebuild asked for.
 */
function watchLook(): void {
  if (watching) return
  watching = true
  onLookChange((look) => {
    for (const variant of variants.values()) paintLook(variant, look === 'new')
  })
  usePhotoStore.subscribe((state, before) => {
    if (state.photo === before.photo) return
    for (const variant of variants.values()) paintPhoto(variant)
  })
}

/** New's normal map and its strength, or none for a plain material. */
function paintNewNormals(variant: Variant): void {
  const { material, family, kind, unit, plain } = variant
  const map = plain ? null : finishNormalMap(family, kind, unit)
  material.normalMap = map
  if (map) {
    const { strength } = newSurface(family, kind)
    material.normalScale.set(strength, strength)
  }
}

/**
 * v31 (SPEC rule 5): the photo maps in the slots the drawn ones hold, when New is drawn, the setting is On and the
 * kind's maps are here; otherwise the drawn map and colour (and in New, the drawn normal map) are put back. Reads the
 * look and the setting as they are now, so it is also what a late arrival calls. Only slots and the colour change:
 * no rebuild is asked for.
 */
function paintPhoto(variant: Variant): void {
  const { material, family, kind, unit, photo } = variant
  if (!photo) return
  const wanted = currentLook() === 'new' && currentPhoto() === 'on'
  const maps = wanted ? photoMaps(family, kind, unit, photo.arrived) : null
  if (maps) {
    material.map = maps.map
    material.normalMap = maps.normal
    material.normalScale.set(1, 1)
    material.color.copy(photo.finishColor).multiplyScalar(maps.gain)
    photo.shown = true
  } else if (photo.shown) {
    material.map = photo.drawnMap
    material.color.copy(photo.drawnColor)
    if (currentLook() === 'new') paintNewNormals(variant)
    photo.shown = false
  }
}

/** The kind's normals, roughness and metalness for the look. */
function paintKind(variant: Variant, isNew: boolean): void {
  const { material, classic, family, kind, keepsSurface } = variant
  if (isNew) {
    paintNewNormals(variant)
    if (!keepsSurface) {
      const spec = newSurface(family, kind)
      material.roughness = spec.roughness ?? classic.roughness
      material.metalness = spec.metalness ?? classic.metalness
    }
  } else {
    material.normalMap = null
    material.normalScale.copy(classic.normalScale)
    material.roughness = classic.roughness
    material.metalness = classic.metalness
  }
}

/**
 * v47: runs a repaint and, on WebGL, lets go of what three holds for the material when its hook ends up changed. three
 * keeps a material's uniforms from the last program it compiled for it, so one going back to a program it compiled
 * before (New, Classic, New) would come back without the hook's uniforms and draw with another material's turn and
 * unit (the shared program keeps the last values sent). A repaint that passes through the kind and back changes
 * nothing, so it keeps its programs.
 */
function keepingUniforms(material: MeshStandardMaterial, repaint: () => void): void {
  const hook = (m: MeshStandardMaterial) => (Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null)
  const before = hook(material)
  repaint()
  if (hook(material) !== before && !webgpu()) material.dispose()
}

/** paintCatalog for a change from outside a repaint: an arrival, the list, what the house draws. */
const repaintCatalog = (variant: Variant) => keepingUniforms(variant.material, () => paintCatalog(variant))

/** Sets a material to New's values, or back to the Classic values it was made with, exactly. */
function paintLook(variant: Variant, isNew: boolean): void {
  keepingUniforms(variant.material, () => paintLookNow(variant, isNew))
}

function paintLookNow(variant: Variant, isNew: boolean): void {
  const { material } = variant
  if (variant.photo?.shown) {
    // The drawn map and colour first; New puts the photo back below if it still should be there.
    material.map = variant.photo.drawnMap
    material.color.copy(variant.photo.drawnColor)
    variant.photo.shown = false
  }
  // The kind first, as for the photo; paintCatalog puts the texture back if it should still be drawn.
  if (variant.catalog && variant.catalog.shown !== 'kind') showKind(variant)
  paintKind(variant, isNew)
  paintPhoto(variant)
  paintCatalog(variant)
  material.needsUpdate = true
}

/** Maps that came in late: painted, and a resting page wakes to show them (SPEC v51 rule 2). */
function arrive(paint: () => void): void {
  paint()
  stir()
}

/** a material's node slots, written as plain properties (nodeSlots.ts) */
const slotsOf = (material: MeshStandardMaterial) => material as unknown as Record<(typeof NODE_SLOTS)[number], unknown>
const webgpu = () => rendererChoice() === 'webgpu'

/**
 * The kind's map, colour, shape and surface back; its normals, and New's surface for a material without a fixed one,
 * are paintKind's (a fixed `surface` or `plain` material keeps the values it was made with, which the stand-ins changed).
 */
function showKind(variant: Variant): void {
  const { material, catalog, classic } = variant
  if (!catalog) return
  material.map = catalog.drawnMap
  material.color.copy(catalog.drawnColor)
  material.roughnessMap = null
  material.roughness = classic.roughness
  material.metalness = classic.metalness
  if (webgpu()) for (const slot of NODE_SLOTS) slotsOf(material)[slot] = null
  showTiling(material, null, 1)
  delete material.userData[CATALOG_SHOWN]
  catalog.shown = 'kind'
}

/** v47: how a drawn texture is tiled: hex or plain, and whether hex tiles turn */
interface Tiling {
  hex: boolean
  turns: boolean
}

/**
 * v47 (SPEC v47 rules 7-9, 15): a catalog material's texture hex-tiled or plain, both with the slow variation, or (null)
 * its kind, three's own shader. WebGL: one hook each (one function for all, so they share a program). WebGPU: the
 * hex-tiled colour, roughness and normal nodes and the mark; plain, the varied colour node (the normal stays what
 * showStandIns put there); the kind, none. The turn and the unit are read live from userData by both renderers.
 */
function showTiling(material: MeshStandardMaterial, tiling: Tiling | null, unit: number): void {
  material.userData[HEX_TURN] = tiling?.turns === false ? 0 : 1
  material.userData[SURFACE_UNIT] = unit
  if (webgpu()) {
    const slots = slotsOf(material)
    const nodes = tiling ? catalogNodes() : null
    const hex = tiling?.hex ? nodes?.hex : undefined
    slots.colorNode = hex?.colorNode ?? nodes?.varied ?? null
    slots.roughnessNode = hex?.roughnessNode ?? null
    if (hex) slots.normalNode = hex.normalNode
    ;(material as unknown as Record<string, unknown>)[HEX_MARK] = hex ? 1 : 0
    return
  }
  if (tiling) material.onBeforeCompile = tiling.hex ? hexBeforeCompile : variedBeforeCompile
  else Reflect.deleteProperty(material, 'onBeforeCompile')
}

/** v47 (SPEC v47 rules 1, 3): whether a catalog texture draws hex-tiled, and whether its tiles turn. */
const tilingOf = (texture: CatalogTexture, entry: CatalogEntry): Tiling => ({ hex: hexTiled(texture, entry), turns: hexDefault(entry).turns })

/** The texture's shape with the stand-ins in its slots, flat in the texture's mean colour (linear). */
function showStandIns(variant: Variant, entry: CatalogEntry): void {
  const { material, catalog, unit } = variant
  if (!catalog) return
  const standIns = catalogStandIns()
  material.map = standIns.colour
  material.normalMap = standIns.normal
  material.roughnessMap = standIns.rough
  material.normalScale.set(1, 1)
  material.roughness = 1
  material.metalness = 0
  material.color.setRGB(...entry.mean)
  material.userData[CATALOG_SHOWN] = true
  const nodes = catalogNodes()
  if (webgpu() && nodes) {
    const [sx, sy] = textureRepeat(entry.size, catalog.texture.scale, unit)
    const turn = (catalog.texture.turn * Math.PI) / 2
    Object.assign(material.userData, { [UV_KEYS.sx]: sx, [UV_KEYS.sy]: sy, [UV_KEYS.cos]: Math.round(Math.cos(turn)), [UV_KEYS.sin]: Math.round(Math.sin(turn)) })
    const slots = slotsOf(material)
    slots.contextNode = nodes.contextNode
    slots.normalNode = nodes.normalNode
  }
  showTiling(material, tilingOf(catalog.texture, entry), unit)
  catalog.shown = 'standIns'
}

function disposeOwn(catalog: CatalogVariant): void {
  for (const texture of catalog.own) texture.dispose()
  catalog.own = []
}

/** The id's maps in the slots, untinted. Only slots and the colour change: the stand-ins' samplers are the maps'. */
function takeMaps(variant: Variant, entry: CatalogEntry, maps: CatalogMaps): void {
  const { material, catalog, unit } = variant
  if (!catalog) return
  if (catalog.maps !== maps) {
    disposeOwn(catalog)
    catalog.maps = maps
    if (!webgpu()) {
      // WebGL: Textures on the maps' sources (one upload), each with this material's uv transform.
      const [sx, sy] = textureRepeat(entry.size, catalog.texture.scale, unit)
      catalog.own = [maps.colour, maps.normal, maps.rough].map((first) => {
        const t = share(first, 1)
        t.repeat.set(sx, sy)
        t.rotation = (catalog.texture.turn * Math.PI) / 2
        return t
      })
    }
  }
  const [colour, normal, rough] = webgpu() ? [maps.colour, maps.normal, maps.rough] : catalog.own
  material.map = colour
  material.normalMap = normal
  material.roughnessMap = rough
  material.color.setRGB(1, 1, 1)
  catalog.shown = 'maps'
}

/**
 * v40 (SPEC v40 rules 5-6): the texture when New is drawn, the list holds the id, the house draws it (the cap) and its
 * download has not failed; otherwise the kind. Reads all of that as it is now, so it is also what an arrival, the
 * list's arrival and a change of the drawn ids call. A change of shape asks for a rebuild; the maps' arrival does not.
 */
function paintCatalog(variant: Variant): void {
  const { material, catalog } = variant
  if (!catalog) return
  const { id } = catalog.texture
  const entry = catalogEntry(id)
  // On WebGPU the texture needs the shared nodes, which the renderer's module gives before anything is drawn.
  if (currentLook() !== 'new' || !entry || !catalogDrawn(id) || catalogFailed(id) || (webgpu() && !catalogNodes())) {
    if (catalog.shown !== 'kind') {
      showKind(variant)
      paintKind(variant, currentLook() === 'new')
      material.needsUpdate = true
    }
    return
  }
  if (catalog.shown === 'kind') {
    // Its shaders compiled ahead first, where that is needed (catalogWarm.ts); the kind meanwhile, and the download
    // (its arrival comes back here and waits too). Not for a selected part whose texture is already here: selecting a
    // textured part shows its texture at once (its shader then builds as any selection's does).
    if (!(variant.glow && catalogReady(id)) && !catalogGate(material, catalog.arrived)) {
      catalogMaps(id, catalog.arrived)
      return
    }
    showStandIns(variant, entry)
    material.needsUpdate = true
  }
  if (catalog.shown === 'maps') return
  const maps = catalogMaps(id, catalog.arrived)
  if (maps) takeMaps(variant, entry, maps)
}

/** Subscribes, once, to the catalog: what the house draws, the list's arrival, and an id's maps being let go. */
function watchCatalogPaint(): void {
  if (watchingCatalog) return
  watchingCatalog = true
  watchCatalog()
  onCatalogChange(() => {
    for (const variant of variants.values()) if (variant.catalog) repaintCatalog(variant)
  })
  onCatalogRelease((id) => {
    for (const variant of variants.values()) {
      const { catalog } = variant
      if (!catalog || catalog.texture.id !== id) continue
      const entry = catalogEntry(id)
      if (catalog.shown === 'maps' && entry) showStandIns(variant, entry)
      disposeOwn(catalog)
      catalog.maps = null
    }
  })
}

/** The shared material for this finish. The same object comes back for the same arguments. */
export function surfaceMaterial(family: FinishFamily, finish: Finish<string>, look: Look = {}): MeshStandardMaterial {
  const { unit = 1, glow, tint, opacity = 1, doubleSided = false, plain = false, inDepth = false, surface } = look
  const color = resolveColor(finish.color)
  // v40: a texture adds to the key; a finish with none keeps the key it had. v47: and its hex tiling as stored.
  const texture = finish.texture
  const textured = texture ? `:${texture.id}@${texture.scale}@${texture.turn}@${texture.hex ?? ''}` : ''
  const key = [family, finish.kind, color, unit, glow ?? '', tint ?? '', opacity, doubleSided, plain, surface ?? '', inDepth].join(':') + textured
  let material = cache.get(key)
  if (!material) {
    watchLook()
    // Drawn tinted (an invalid edit's red), a textured finish draws its kind.
    const catalog = texture !== undefined && tint === undefined
    if (catalog) watchCatalogPaint()
    const [roughness, metalness] = surface ?? SURFACE[family][finish.kind] ?? [0.9, 0]
    const fade = opacity < 1
    material = new MeshStandardMaterial({
      color: tint ?? color,
      map: plain ? null : finishTexture(family, finish.kind, unit),
      roughness,
      metalness,
      emissive: glow ?? '#000000',
      emissiveIntensity: glow ? GLOW : 0,
      transparent: fade,
      opacity,
      depthWrite: !fade || inDepth,
      side: doubleSided ? DoubleSide : FrontSide,
    })
    // v40: the node slots as own properties now, on every finish material, before anything else is added: their place is
    // part of the shader's key (nodeSlots.ts), so a textured finish drawing its kind keys as the same finish untextured.
    // v47: and the hex mark.
    if (webgpu()) initNodeSlots(material)
    // The pattern was stored darker by its headroom (sRGB); raise the colour by as much (linear).
    const headroom = material.map ? patternFor(family, finish.kind)?.headroom : undefined
    if (headroom) material.color.multiplyScalar(headroom ** SRGB_GAMMA)
    cache.set(key, material)
    const variant: Variant = {
      material,
      family,
      kind: finish.kind,
      unit,
      plain,
      keepsSurface: plain || tint !== undefined || surface !== undefined,
      tinted: tint !== undefined,
      glow: glow !== undefined,
      classic: { roughness, metalness, normalScale: material.normalScale.clone() },
    }
    if (catalog) {
      variant.catalog = { texture: { ...texture }, drawnMap: material.map, drawnColor: material.color.clone(), shown: 'kind', maps: null, own: [], arrived: () => arrive(() => repaintCatalog(variant)) }
    } else if (material.map && tint === undefined && photoKind(family, finish.kind)) {
      // finishColor: the colour as the user chose it (linear), before the pattern's headroom raised it.
      variant.photo = { drawnMap: material.map, drawnColor: material.color.clone(), finishColor: new Color(color), shown: false, arrived: () => arrive(() => paintPhoto(variant)) }
    }
    variants.set(material, variant)
    // Made while New is drawn, it starts with New's values.
    if (currentLook() === 'new') paintLook(variant, true)
  }
  return material
}

/**
 * v40 (SPEC v40 rule 7): whether a textured material may leave its kind for its texture now; if not, `release` is called
 * once it may. catalogWarm.ts sets it; until then, and in tests, always.
 */
type CatalogGate = (material: MeshStandardMaterial, release: () => void) => boolean
let catalogGate: CatalogGate = () => true

export function setCatalogGate(gate: CatalogGate | null): void {
  catalogGate = gate ?? (() => true)
}

/**
 * v40 (SPEC v40 rule 7): for a finish's material, the material it is or would be with a texture, as a copy to compile
 * ahead: its own properties in its own order (a clone), then the node slots, as surfaceMaterial makes a textured one,
 * with the stand-ins in the slots and the texture's surface. Null for a material tinted, not a finish's, or already
 * drawing its texture, and on WebGPU before the nodes are there.
 */
export function catalogShapeCopy(material: Material): MeshStandardMaterial | null {
  const variant = variants.get(material as MeshStandardMaterial)
  if (!variant || variant.tinted || (variant.catalog && variant.catalog.shown !== 'kind')) return null
  const nodes = catalogNodes()
  if (webgpu() && !nodes) return null
  const standIns = catalogStandIns()
  const copy = variant.material.clone()
  if (nodes && webgpu()) {
    // the slots and the mark first, in their order (clone() leaves them out), then their values
    copyNodeSlots(variant.material, copy)
    const slots = slotsOf(copy)
    slots.contextNode = nodes.contextNode
    slots.normalNode = nodes.normalNode
    Object.assign(copy.userData, { [UV_KEYS.sx]: 1, [UV_KEYS.sy]: 1, [UV_KEYS.cos]: 1, [UV_KEYS.sin]: 0 })
  }
  // v47: tiled as its texture would draw (a part without one yet, as a plain texture: the pick's gate compiles a
  // hex-tiled one)
  const entry = variant.catalog ? catalogEntry(variant.catalog.texture.id) : null
  showTiling(copy, variant.catalog && entry ? tilingOf(variant.catalog.texture, entry) : { hex: false, turns: true }, variant.unit)
  copy.map = standIns.colour
  copy.normalMap = standIns.normal
  copy.roughnessMap = standIns.rough
  copy.normalScale.set(1, 1)
  copy.roughness = 1
  copy.metalness = 0
  return copy
}

/** v40: how many textured materials draw their kind, their stand-ins and their maps (for tests and measurements). */
export function catalogShown(): Record<CatalogVariant['shown'], number> {
  const shown = { kind: 0, standIns: 0, maps: 0 }
  for (const variant of variants.values()) if (variant.catalog) shown[variant.catalog.shown]++
  return shown
}
