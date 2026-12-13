// One material per (family, kind, resolved colour, look), shared by every object that wears it:
// the kind's pattern, tinted by the colour. Never made per render.
import { DoubleSide, FrontSide, MeshStandardMaterial, type Vector2 } from 'three'
import { resolveColor, type FinishFamily } from '../../core/finishes'
import { currentLook, onLookChange } from '../../core/look'
import type { Finish } from '../../core/types'
import { newSurface } from './newLook'
import { finishNormalMap } from './normalMaps'
import { patternFor } from './patterns'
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
}

const variants = new Map<MeshStandardMaterial, Variant>()
let watching = false

/** Subscribes, once, to the drawn look: every cached material then switches in place. */
function watchLook(): void {
  if (watching) return
  watching = true
  onLookChange((look) => {
    for (const variant of variants.values()) paintLook(variant, look === 'new')
  })
}

/** Sets a material to New's values, or back to the Classic values it was made with, exactly. */
function paintLook(variant: Variant, isNew: boolean): void {
  const { material, classic, family, kind, unit, plain, keepsSurface } = variant
  if (isNew) {
    const map = plain ? null : finishNormalMap(family, kind, unit)
    material.normalMap = map
    if (map) {
      const { strength } = newSurface(family, kind)
      material.normalScale.set(strength, strength)
    }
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
    variants.set(material, variant)
    // Made while New is drawn, it starts with New's values.
    if (currentLook() === 'new') paintLook(variant, true)
  }
  return material
}
