// The decisions of a drag on a selected opening. Pure, so the tests can state the rules without a canvas.
import type { HouseDoc, Id, Opening } from '../../core/types'
import { cornerSnapped } from './cornerSnap'
import type { OpeningGhost } from './ghostStore'
import { specProblem } from './placement'
import { anchored } from './runs'

/** A press is a drag only once its spot differs from the opening's own, so a plain click changes nothing. */
export function isDragging(ghost: OpeningGhost | null, id: Id, offset: number): boolean {
  return ghost?.movingId === id && ghost.offset !== offset
}

/**
 * v44 (SPEC v44 E2, E3): the opening moved to `offset` along its run (its own wall's frame, past its ends onto the
 * walls it carries on into): snapped onto a corner in reach, and anchored on the wall under its centre. The ghost
 * draws it and the release commits it, so the two are one.
 */
export function movedTo(doc: HouseDoc, id: Id, offset: number): Opening | null {
  const opening = doc.openings[id]
  if (!opening) return null
  return anchored(doc, cornerSnapped(doc, { ...opening, offset }))
}

/** The opening as this drag asks for it; null while it asks for nothing: the press never reached it, or it is where it was. */
function asked(doc: HouseDoc, ghost: OpeningGhost | null, id: Id): Opening | null {
  if (!ghost || ghost.movingId !== id) return null
  const opening = doc.openings[id]
  return !opening || opening.offset === ghost.offset ? null : movedTo(doc, id, ghost.offset)
}

/** v57: why the opening cannot go where this drag has it; null when it can, or asks for nothing. */
export function moveProblem(doc: HouseDoc, ghost: OpeningGhost | null, id: Id): string | null {
  const moved = asked(doc, ghost, id)
  return moved && specProblem(doc, moved.wallId, moved, moved.offset, id)
}

/** The opening a release commits, or null when there is nothing to commit, or the spot is invalid. */
export function releasePlace(doc: HouseDoc, ghost: OpeningGhost | null, id: Id): Opening | null {
  return moveProblem(doc, ghost, id) === null ? asked(doc, ghost, id) : null
}
