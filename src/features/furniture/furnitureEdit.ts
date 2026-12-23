// v18: the selected piece's card edits (SPEC v18 rule 4), one commit each and none when nothing changes.
import { useHouse } from '../../core/store'
import type { Furniture, Id, PlantShape } from '../../core/types'
import { isPlantKind, normalDeg, sizeEditable, sizeLimits, type FurnitureSize } from './furnitureKinds'
import { firstShape, naturalWidth, plantForm, plantShapes } from './plantShapes'

/** Rounded to a tenth of a millimetre, so a stepped value compares equal to a typed one. */
export const tidySize = (metres: number) => Math.round(metres * 1e4) / 1e4 + 0
const clamp = (value: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, value))

/** A size set within its kind's limits; a kitchen run's marks stay on it. */
export function setFurnitureSize(id: Id, size: FurnitureSize, value: number): void {
  const house = useHouse.getState()
  const piece = house.doc.furniture[id]
  if (!piece || !sizeEditable(piece.kind, size)) return
  const next = tidySize(clamp(value, sizeLimits(piece.kind, size)))
  if (next === piece[size]) return
  house.commit('Resize furniture', (draft) => {
    const target = draft.furniture[id]
    target[size] = next
    if (size === 'width' && target.marks) for (const mark of target.marks) mark.at = Math.min(next, mark.at)
  })
}

/** Any angle; stored in [0, 360). */
export function setFurnitureRotation(id: Id, degrees: number): void {
  const house = useHouse.getState()
  const piece = house.doc.furniture[id]
  if (!piece) return
  const next = normalDeg(Math.round(degrees * 1e6) / 1e6)
  if (next === piece.rotationDeg) return
  house.commit('Turn furniture', (draft) => void (draft.furniture[id].rotationDeg = next))
}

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

/** v52: another shape for a plant, as one commit (SPEC v52 rule 8). */
export function setPlantShape(id: Id, shape: PlantShape): void {
  const house = useHouse.getState()
  const piece = house.doc.furniture[id]
  if (!piece) return
  const next = shapedPlant(piece, shape)
  if (next !== piece) house.commit('Change the plant', (draft) => void (draft.furniture[id] = structuredClone(next)))
}

/** v52: New shape: the plant grown again from another seed (SPEC v52 rule 8). */
export function regrowPlant(id: Id): void {
  const house = useHouse.getState()
  const piece = house.doc.furniture[id]
  if (!piece || !isPlantKind(piece.kind)) return
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  house.commit('New shape', (draft) => void (draft.furniture[id].seed = seed))
}
