// The two things the placement tool does with a pointer on a wall: show the ghost there, or place an opening.
// Walls and the openings themselves both call these, so the rule lives in one place.
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { wallLength } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { isValidPlacement, OPENING_LABELS, snapOffset } from './placement'

/** Shows the ghost at the snapped spot under along (metres from the wall's a end). */
export function hoverOpeningAt(wallId: Id, along: number): void {
  const wall = useHouse.getState().doc.walls[wallId]
  if (!wall) return useOpeningGhost.getState().hide()
  useOpeningGhost.getState().show({ wallId, offset: snapOffset(along, wallLength(wall)), movingId: null })
}

/** Places the chosen kind at the snapped spot, if valid. One commit. */
export function placeOpeningAt(wallId: Id, along: number): void {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return
  const { openingKind, openingFlip } = useUI.getState()
  const offset = snapOffset(along, wallLength(wall))
  // Invalid spots show red as the ghost, and a click there does nothing.
  if (!isValidPlacement(doc, wallId, openingKind, offset)) return
  const id = crypto.randomUUID()
  commit(`Place ${OPENING_LABELS[openingKind].toLowerCase()}`, (draft) => {
    draft.openings[id] = { id, wallId, kind: openingKind, offset, flip: openingFlip }
  })
}
