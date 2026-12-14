// One material per (family, kind, resolved colour, look), shared by every object that wears it:
// the kind's pattern, tinted by the colour. Never made per render.
import { Color, DoubleSide, FrontSide, MeshStandardMaterial, type Texture, type Vector2 } from 'three'
import { resolveColor, type FinishFamily } from '../../core/finishes'
import { currentLook, onLookChange } from '../../core/look'
import { currentPhoto, usePhotoStore } from '../../core/photo'
import type { Finish } from '../../core/types'
import { newSurface } from './newLook'
import { finishNormalMap } from './normalMaps'
import { patternFor } from './patterns'
import { photoKind, photoMaps } from './photo'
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
  classic: { roughness: number; metalness: number; normalScale: Vector2 }
  /**
   * v31: a patterned, untinted material of a kind with photo maps. What it is drawn with without them (its drawn map
   * and colour, the pattern's headroom included), the finish's own colour (linear), whether the photo is in its slots
   * now, and the one callback its maps' arrival calls.
   */
  photo?: { drawnMap: Texture | null; drawnColor: Color; finishColor: Color; shown: boolean; arrived: () => void }
}

const variants = new Map<MeshStandardMaterial, Variant>()
let watching = false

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

/** Sets a material to New's values, or back to the Classic values it was made with, exactly. */
function paintLook(variant: Variant, isNew: boolean): void {
  const { material, classic, family, kind, keepsSurface } = variant
  if (variant.photo?.shown) {
    // The drawn map and colour first; New puts the photo back below if it still should be there.
    material.map = variant.photo.drawnMap
    material.color.copy(variant.photo.drawnColor)
    variant.photo.shown = false
  }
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
  paintPhoto(variant)
  material.needsUpdate = true
}

/** The shared material for this finish. The same object comes back for the same arguments. */
export function surfaceMaterial(family: FinishFamily, finish: Finish<string>, look: Look = {}): MeshStandardMaterial {
  const { unit = 1, glow, tint, opacity = 1, doubleSided = false, plain = false, surface } = look
  const color = resolveColor(finish.color)
  const key = [family, finish.kind, color, unit, glow ?? '', tint ?? '', opacity, doubleSided, plain, surface ?? ''].join(':')
  let material = cache.get(key)
  if (!material) {
    watchLook()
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
      depthWrite: !fade,
      side: doubleSided ? DoubleSide : FrontSide,
    })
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
      classic: { roughness, metalness, normalScale: material.normalScale.clone() },
    }
    if (material.map && tint === undefined && photoKind(family, finish.kind)) {
      // finishColor: the colour as the user chose it (linear), before the pattern's headroom raised it.
      variant.photo = { drawnMap: material.map, drawnColor: material.color.clone(), finishColor: new Color(color), shown: false, arrived: () => paintPhoto(variant) }
    }
    variants.set(material, variant)
    // Made while New is drawn, it starts with New's values.
    if (currentLook() === 'new') paintLook(variant, true)
  }
  return material
}
