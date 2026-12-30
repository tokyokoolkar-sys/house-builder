// What the bar and More change on a plant, one commit each and none when nothing changes. A piece's sizes are pulled (furnitureSizing).
import { editEach, type Ids } from '../../core/editEach'
import type { Furniture, PlantShape } from '../../core/types'
import { isPlantKind, sizeLimits } from './furnitureKinds'
import { firstShape, naturalWidth, plantForm, plantShapes } from './plantShapes'

/** Rounded to a tenth of a millimetre, so a stepped value compares equal to a typed one. */
export const tidySize = (metres: number) => Math.round(metres * 1e4) / 1e4 + 0
const clamp = (value: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, value))

/**
 * v52: the piece in another shape: a tree or a shrub takes the shape's own width and depth at the height it has, within
 * its limits; a planter keeps its box. The kind's first shape is not written down. Itself when the shape is not one of
 * its kind's, or is the one it has.
 */
export function shapedPlant(piece: Furniture, shape: PlantShape | undefined): Furniture {
  if (!shape || !plantShapes(piece.kind).includes(shape) || plantForm(piece) === shape) return piece
  const next: Furniture = { ...piece, shape }
  if (shape === firstShape(piece.kind)) delete next.shape
  if (piece.kind !== 'planter') {
    const across = tidySize(Math.round(naturalWidth(shape, piece.height) * 100) / 100)
    next.width = clamp(across, sizeLimits(piece.kind, 'width'))
    next.depth = clamp(across, sizeLimits(piece.kind, 'depth'))
  }
  return next
}

const NOT_ITS_SHAPE = 'that shape is for other plants'

/** v52: another shape for a plant, as one commit (SPEC v52 rule 8), or for several (SPEC v57 rule 25). */
export const setPlantShape = (ids: Ids, shape: PlantShape): void =>
  void editEach('Change the plant', 'furniture', ids, (own) => (plantShapes(own.kind).includes(shape) ? shapedPlant(own, shape) : NOT_ITS_SHAPE))

/** v52: the plant grown again from another seed (SPEC v52 rule 8), each of several from its own. */
export const regrowPlant = (ids: Ids): void =>
  void editEach('Grow another', 'furniture', ids, (own) => (isPlantKind(own.kind) ? { ...own, seed: crypto.getRandomValues(new Uint32Array(1))[0] } : own))
