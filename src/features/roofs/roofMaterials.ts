// The roof's materials: each finish's pattern tinted by its colour, shared by every roof that wears it.
import type { MeshStandardMaterial } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { RoofShape } from '../../core/types'
import { surfaceMaterial, type Look } from '../finishes/materials'
import { SHINGLE_TILE } from './roofGeometry'

const GHOST_OPACITY = 0.5

export interface RoofMaterials {
  /** flat: top and bottom (caps), then the edge (sides) */
  slab: MeshStandardMaterial[]
  /** gable and cone: the slopes */
  slope: MeshStandardMaterial
  /** gable: the end walls */
  ends: MeshStandardMaterial
}

type RoofLook = 'solid' | 'invalid' | 'ghost'

/**
 * The materials of a roof with these finishes. Red when the roof being dragged or placed would be invalid,
 * translucent for the tool's ghost. A gable's slopes are laid in SHINGLE_TILE units, a flat roof's top in metres.
 */
export function roofMaterialsFor({ slopes, ends }: Pick<RoofShape, 'slopes' | 'ends'>, look: RoofLook = 'solid'): RoofMaterials {
  const shown: Look =
    look === 'invalid'
      ? { tint: COLOR_INVALID, opacity: INVALID_OPACITY }
      : look === 'ghost'
        ? { opacity: GHOST_OPACITY }
        : {}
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

/** The translucent gable the roof tool previews before you close it: v1-v5's shingle slopes and chalk ends. */
export const ghostRoofMaterials = (): RoofMaterials =>
  roofMaterialsFor({ slopes: DEFAULT_FINISH.slopes(false), ends: DEFAULT_FINISH.ends(false) }, 'ghost')
