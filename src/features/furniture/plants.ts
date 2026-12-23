// v19: the plants (SPEC v19 rule 8, v52): the Outdoor kinds and the exceptions v18's rules make for them, in one place.
import type { Furniture } from '../../core/types'
import { stemsIn } from '../plants/plantGeometry'
import type { StemBox } from '../plants/plantBody'
import { furnitureGeometry, geometryKey, type GeometryInput } from './furnitureGeometry'
import { isPlantKind } from './furnitureKinds'

/** Whether a kind is a plant: no zones, no wall snap, no clashes, fixed colours, picked by its hull. */
export const isPlant = isPlantKind

/** the stems of the trees last asked for: few numbers each, so they outlive the trees' geometry */
const stems = new Map<string, readonly StemBox[]>()
const STEMS_MOST = 1000

/**
 * v52 (SPEC v52 rule 12): what stops the walker of a tree, as boxes of its own plan (before it is turned or mirrored):
 * its stems as drawn, not its crown. Undefined for what is no tree: its whole body stops.
 */
export function treeStems(piece: Pick<Furniture, 'kind'> & GeometryInput): readonly StemBox[] | undefined {
  if (piece.kind !== 'tree' && piece.kind !== 'small-tree') return undefined
  const key = geometryKey(piece)
  const known = stems.get(key)
  if (known) return known
  if (stems.size >= STEMS_MOST) stems.clear()
  const found = stemsIn(furnitureGeometry(piece))
  stems.set(key, found)
  return found
}
