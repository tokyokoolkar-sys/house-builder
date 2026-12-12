// v18: the selected piece's card edits (SPEC v18 rule 4), one commit each and none when nothing changes.
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { normalDeg, sizeEditable, sizeLimits, type FurnitureSize } from './furnitureKinds'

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

