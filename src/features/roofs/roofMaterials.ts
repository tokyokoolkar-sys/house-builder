// The roof's materials, shared by every roof. Created on first use, since the shingle texture needs a canvas.
import { DoubleSide, MeshStandardMaterial, type CanvasTexture } from 'three'
import { COLOR_INVALID, INVALID_OPACITY, PALETTE_HEX } from '../../core/constants'
import { shingleTexture } from './shingles'

const SLAB = '#b9ab97'
/** the flat roof's edge: a shade darker than its top */
const TRIM = '#a0927f'
const SHINGLE = '#9c5b3e'
const GHOST_OPACITY = 0.5

export interface RoofMaterials {
  /** flat: top and bottom (caps), then trim (sides) */
  slab: MeshStandardMaterial[]
  /** gable: the slopes, then the chalk ends */
  slope: MeshStandardMaterial
  ends: MeshStandardMaterial
}

let texture: CanvasTexture | null = null
const sets = new Map<string, RoofMaterials>()

function materials(key: string, { invalid, ghost }: { invalid: boolean; ghost: boolean }): RoofMaterials {
  const cached = sets.get(key)
  if (cached) return cached
  texture ??= shingleTexture()
  const fade = ghost || invalid
  const opacity = ghost ? GHOST_OPACITY : invalid ? INVALID_OPACITY : 1
  const common = { transparent: fade, opacity, depthWrite: !fade }
  const tint = (base: string) => (invalid ? COLOR_INVALID : base)
  const set: RoofMaterials = {
    slab: [
      new MeshStandardMaterial({
        color: tint(SLAB),
        roughness: 0.95,
        ...common,
      }),
      new MeshStandardMaterial({
        color: tint(TRIM),
        roughness: 0.95,
        ...common,
      }),
    ],
    slope: new MeshStandardMaterial({
      color: tint(SHINGLE),
      map: texture,
      roughness: 0.9,
      ...common,
    }),
    ends: new MeshStandardMaterial({
      color: tint(PALETTE_HEX.chalk),
      roughness: 0.92,
      side: DoubleSide,
      ...common,
    }),
  }
  sets.set(key, set)
  return set
}

/** Red when the roof being dragged or placed would be invalid. */
export const roofMaterials = (invalid: boolean): RoofMaterials => materials(`solid:${invalid}`, { invalid, ghost: false })

/** The translucent gable the roof tool previews before you close it. */
export const ghostRoofMaterials = (): RoofMaterials => materials('ghost', { invalid: false, ghost: true })
