// The roof's materials: each finish's pattern tinted by its colour, shared by every roof that wears it.
import type { MeshStandardMaterial } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'
import type { RoofShape } from '../../core/types'
import { surfaceMaterial, type Look } from '../finishes/materials'
import { SHINGLE_TILE } from './roofGeometry'

/** v57 (SPEC v57 rule 8): of one that waits to be placed, as solid as a wall that does */
const GHOST_OPACITY = 0.7

export interface RoofMaterials {
  /** flat: top and bottom (caps), then the edge (sides) */
  slab: MeshStandardMaterial[]
  /** gable and cone: the slopes */
  slope: MeshStandardMaterial
  /** gable: the end walls */
  ends: MeshStandardMaterial
}

export type RoofLook = 'solid' | 'invalid' | 'ghost'

export const lookOf = (look: RoofLook): Look =>
  look === 'invalid' ? { tint: COLOR_INVALID, opacity: INVALID_OPACITY } : look === 'ghost' ? { opacity: GHOST_OPACITY, inDepth: true } : {}

/**
 * The materials of a roof with these finishes. Red when the roof being dragged or placed would be invalid,
 * translucent while it waits to be placed. A gable's slopes are laid in SHINGLE_TILE units, a flat roof's top in metres.
 */
export function roofMaterialsFor({ slopes, ends }: Pick<RoofShape, 'slopes' | 'ends'>, look: RoofLook = 'solid'): RoofMaterials {
  const shown = lookOf(look)
  return {
    slab: [
      surfaceMaterial('roof', slopes, shown),
      surfaceMaterial('wall', ends, shown),
    ],
    // A membrane has seams only on a flat roof; on a pitched one it draws plain.
    slope: surfaceMaterial('roof', slopes, { ...shown, unit: SHINGLE_TILE, plain: slopes.kind === 'membrane' }),
    ends: surfaceMaterial('wall', ends, { ...shown, doubleSided: true }),
  }
}
