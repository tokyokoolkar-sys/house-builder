// v16: the "Corner" button (SPEC v16 rule 11): an opening extended to a corner end, and its twin on the other wall.
// Pure, so the card and the tests agree; edit.ts commits it.
import { OPENING_END_MARGIN, OPENING_MIN_SIZE } from '../../core/constants'
import type { HouseDoc, Id, Opening, Side } from '../../core/types'
import { arcLength } from '../walls/arc'
import { cornerEnds, depthAtCorner, endsAtCorners, innerSide, intoWall, pairOf, worldSill, type CornerEnd } from './corner'
import { specProblem } from './placement'
import { rounded } from './spec'

export const NO_CORNER_ROOM = 'No room for a corner window here'

/** The corner end the "Corner" button works at for this opening: the nearer one when both of its wall's ends are; null when it has none. */
export function cornerButtonEnd(doc: HouseDoc, id: Id): CornerEnd | null {
  const opening = doc.openings[id]
  if (!opening || !endsAtCorners(opening) || pairOf(doc, id)) return null
  const wall = doc.walls[opening.wallId]
  if (!wall) return null
  const [atA, atB] = cornerEnds(doc, wall.id)
  if (atA && atB) return opening.offset <= arcLength(wall) - opening.offset ? atA : atB
  return atA ?? atB
}

const otherSide = (side: Side): Side => (side === 'left' ? 'right' : 'left')

/**
 * The opening run out to its corner end (its other end kept) and its twin on the neighbour wall: the same world sill,
 * height, fill, style, panes, finishes and depth side, as wide as the opening was, held to the neighbour's free span.
 * Or why not.
 */
export function cornerWindow(doc: HouseDoc, id: Id): { opening: Opening; twin: Opening } | { error: string } {
  const corner = cornerButtonEnd(doc, id)
  const own = doc.openings[id]
  if (!corner || !own) return { error: NO_CORNER_ROOM }
  const wall = doc.walls[own.wallId]
  const other = doc.walls[corner.other.wallId]
  const length = arcLength(wall)
  const [start, end] = [own.offset - own.width / 2, own.offset + own.width / 2]
  const opening: Opening =
    corner.end === 1
      ? { ...structuredClone(own), width: rounded(length - start), offset: rounded((start + length) / 2) }
      : { ...structuredClone(own), width: rounded(end), offset: rounded(end / 2) }
  // The extended opening by the same rules as any edit; the margin does not apply at the corner.
  const problem = specProblem(doc, wall.id, opening, opening.offset, id)
  if (problem) return { error: problem }

  // The neighbour's free span from the corner: up to its nearest opening, or its far end's margin.
  const otherLength = arcLength(other)
  const fromCorner = (o: Opening) => (corner.other.end === 1 ? otherLength - (o.offset + o.width / 2) : o.offset - o.width / 2)
  const others = Object.values(doc.openings).filter((o) => o.wallId === other.id)
  const free = Math.min(otherLength - OPENING_END_MARGIN, ...others.map(fromCorner))
  const width = rounded(Math.min(own.width, free))
  if (width < OPENING_MIN_SIZE - 1e-9) return { error: NO_CORNER_ROOM }

  const side = depthAtCorner(wall, corner.end, intoWall(other, corner.other.end), own.depth)
  const inner = innerSide(other, corner.other.end, intoWall(wall, corner.end))
  const twin: Opening = {
    ...structuredClone(own),
    id: crypto.randomUUID(),
    wallId: other.id,
    width,
    offset: rounded(corner.other.end === 1 ? otherLength - width / 2 : width / 2),
    // The same world height, whatever the two walls stand on.
    sill: rounded(own.sill + worldSill(doc, wall, 0) - worldSill(doc, other, 0)),
    flip: false,
  }
  delete twin.depth
  if (side !== 'middle') twin.depth = side === 'inner' ? inner : otherSide(inner)
  delete twin.hidden
  delete twin.locked
  const probe = { ...doc, openings: { ...doc.openings, [id]: opening } }
  if (specProblem(probe, other.id, twin, twin.offset, twin.id)) return { error: NO_CORNER_ROOM }
  return { opening, twin }
}
