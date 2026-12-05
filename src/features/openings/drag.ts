// The decisions of a drag on a selected opening. Pure, so the tests can state the rules without a canvas.
import type { HouseDoc, Id } from '../../core/types'
import type { OpeningGhost } from './ghostStore'
import { isValidPlacement } from './placement'

/** A press is a drag only once its spot differs from the opening's own, so a plain click changes nothing. */
export function isDragging(ghost: OpeningGhost | null, id: Id, offset: number): boolean {
  return ghost?.movingId === id && ghost.offset !== offset
}

/**
 * The offset a release commits, or null when there is nothing to commit: the press
 * never reached this opening, the spot is unchanged, or the spot is invalid.
 */
export function releaseOffset(doc: HouseDoc, ghost: OpeningGhost | null, id: Id): number | null {
  if (!ghost || ghost.movingId !== id) return null
  const opening = doc.openings[id]
  if (!opening || opening.offset === ghost.offset) return null
  if (!isValidPlacement(doc, opening.wallId, opening.width, ghost.offset, id)) return null
  return ghost.offset
}
