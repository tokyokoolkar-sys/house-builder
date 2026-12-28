// v44 (SPEC v44 E3): an end placed, dragged or sized near a corner snaps onto it, and joins a window already ending
// there. Replaces v16's Corner button. Pure, so the ghost draws exactly the opening a commit writes.
import { CORNER_SNAP } from '../../core/constants'
import { snapsOff } from '../../core/noSnap'
import type { HouseDoc, Opening, OpeningDepth, Side } from '../../core/types'
import { runOf } from './alongRun'
import { cornerEndAt, depthAtCorner, endsAtCorners, innerSide, intoWall, spanEndsAt, worldSill } from './corner'
import { placedOf } from './edit'
import { resized, type Edge, type Placed } from './resize'
import { holesOf, runEnds } from './runs'
import { rounded } from './spec'

const SLACK = 1e-9

const otherSide = (side: Side): Side => (side === 'left' ? 'right' : 'left')
const swapped = (depth: OpeningDepth | undefined): OpeningDepth | undefined => (depth === 'left' ? 'right' : depth === 'right' ? 'left' : depth)

/**
 * The opening with a span end within CORNER_SNAP of a corner end of its run moved onto that corner: sizing (`edge`),
 * that end alone, the other kept; placing or moving, the whole span, onto the nearer corner when both are in reach.
 * Where an opening of the same fill already ends at that corner on the other wall, it takes that one's sill, height
 * and depth side, so the two join (on stacked windows there, the one nearest in height). Unchanged when no corner is
 * in reach, or the opening may not end at a corner (SPEC v16 rule 11: rect glass and bare holes). Its offset stays in
 * its own wall's frame, so it may lie past that wall: `anchored` puts it on the wall under its centre. v56 (SPEC v56 rule 11):
 * with Alt held no corner takes hold.
 */
export function cornerSnapped(doc: HouseDoc, asked: Opening, edge?: 'start' | 'end'): Opening {
  const wall = doc.walls[asked.wallId]
  if (!wall || snapsOff() || !endsAtCorners(asked)) return asked
  const run = runOf(doc, asked)
  if (!run.length) return asked
  const [lo, hi] = [run[0].from, run.at(-1)!.to]
  const ends = runEnds(run)
  const corners = ends.map((one) => cornerEndAt(doc, one.wall.id, one.end))
  let start = asked.offset - asked.width / 2
  let end = asked.offset + asked.width / 2
  const reach = [corners[0] && edge !== 'end' ? Math.abs(start - lo) : Infinity, corners[1] && edge !== 'start' ? Math.abs(end - hi) : Infinity]
  const at: 0 | 1 = reach[0] <= reach[1] ? 0 : 1
  if (reach[at] > CORNER_SNAP + SLACK) return asked
  if (edge === 'start') start = lo
  else if (edge === 'end') end = hi
  else {
    const shift = at === 0 ? lo - start : hi - end
    start += shift
    end += shift
  }
  const snapped: Opening = { ...asked, offset: rounded((start + end) / 2), width: rounded(end - start) }

  // The corner's other wall, and a window there to join.
  const corner = corners[at]!
  const own = ends[at]
  const other = doc.walls[corner.other.wallId]
  const centre = (wallBottom: number, o: Pick<Opening, 'sill' | 'height'>) => wallBottom + o.sill + o.height / 2
  const mine = centre(worldSill(doc, wall, 0), snapped)
  const twin = holesOf(doc, other.id)
    .filter((o) => o.id !== asked.id && o.fill === asked.fill && endsAtCorners(o) && spanEndsAt(other, o, corner.other.end))
    .sort((p, q) => Math.abs(centre(worldSill(doc, other, 0), p) - mine) - Math.abs(centre(worldSill(doc, other, 0), q) - mine))[0]
  if (!twin) return snapped
  snapped.sill = rounded(worldSill(doc, other, twin.sill) - worldSill(doc, wall, 0))
  snapped.height = twin.height
  // Its depth side at the corner, the same as the twin's: read on the wall it ends on, then in its own wall's sense.
  const side = depthAtCorner(other, corner.other.end, intoWall(own.wall, own.end), twin.depth)
  const inner = innerSide(own.wall, own.end, intoWall(other, corner.other.end))
  const onEndWall: OpeningDepth | undefined = side === 'middle' ? undefined : side === 'inner' ? inner : otherSide(inner)
  const segment = run[at === 0 ? 0 : run.length - 1]
  const depth = segment.reversed ? swapped(onEndWall) : onEndWall
  if (depth === undefined) delete snapped.depth
  else snapped.depth = depth
  return snapped
}

/**
 * v44 (SPEC v44 E2, E3): the size and place a handle dragged to `at` gives: metres along the opening's run for a side
 * (its wall's frame, so past its ends onto the walls it runs on into; held to the run by the pointer), a height for
 * the top and bottom. A side in reach of a corner snaps onto it and joins a window ending there (`cornerSnapped`),
 * in place of v16's snap to its wall's end. Always from the committed opening, so each move stands on its own.
 */
export function sizedAlong(doc: HouseDoc, opening: Opening, edge: Edge, at: number): Placed {
  const placed = resized(placedOf(opening), edge, at)
  if (edge !== 'start' && edge !== 'end') return placed
  const asked: Opening = { ...opening, ...placed.spec, offset: placed.offset }
  const snapped = cornerSnapped(doc, asked, edge)
  if (snapped === asked) return placed
  const { width, sill, height } = snapped
  const depth = (snapped.depth ?? 'middle') === (opening.depth ?? 'middle') ? {} : { depth: snapped.depth ?? 'middle' }
  return { spec: { ...placed.spec, width, sill, height }, offset: snapped.offset, ...depth }
}
