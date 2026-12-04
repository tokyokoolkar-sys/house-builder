// Adding walls so that every junction is an endpoint.
import { OPENING_SIZES } from '../../core/constants'
import { distance } from '../../core/geometry'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { distanceAlong, isCovered, meetingPoints, orderAlong, samePoint, TOLERANCE } from './planar'

export type Segment = [Vec2, Vec2]
export type InsertResult = { doc: HouseDoc } | { error: string } | { unchanged: true }

const BLOCKED = "Walls can't cross a door or window"

/**
 * Splits one wall of `doc` (a working copy) at those of `points` that lie
 * strictly inside it, moving its openings onto the pieces. False, with nothing
 * changed, if a split would fall inside an opening.
 */
function splitWall(doc: HouseDoc, wall: Wall, points: readonly Vec2[]): boolean {
  const length = distance(wall.a, wall.b)
  const inside = points.filter((p) => {
    const along = distanceAlong(wall.a, wall.b, p)
    return along > TOLERANCE && along < length - TOLERANCE
  })
  const cuts = orderAlong(wall.a, wall.b, inside)
  if (cuts.length === 0) return true

  const starts = [0, ...cuts.map((p) => distanceAlong(wall.a, wall.b, p))]
  const openings = Object.values(doc.openings).filter((o) => o.wallId === wall.id)
  for (const { kind, offset } of openings) {
    const half = OPENING_SIZES[kind].width / 2
    if (starts.some((cut) => cut > offset - half + TOLERANCE && cut < offset + half - TOLERANCE)) return false
  }

  const ends = [wall.a, ...cuts, wall.b]
  // The piece at the original a keeps the id.
  const ids: Id[] = [wall.id, ...cuts.map(() => crypto.randomUUID())]
  ids.forEach((id, i) => {
    doc.walls[id] = { ...wall, id, a: { ...ends[i] }, b: { ...ends[i + 1] }, paint: { ...wall.paint } }
  })
  for (const opening of openings) {
    const piece = starts.findLastIndex((start) => start <= opening.offset)
    // An offset before the wall (only a hand-edited file) stays on the first piece.
    const i = Math.max(0, piece)
    doc.openings[opening.id] = { ...opening, wallId: ids[i], offset: opening.offset - starts[i] }
  }
  return true
}

/**
 * Inserts the segments in order, splitting new and existing walls wherever they
 * meet and never duplicating a stretch of wall. The given doc is not touched.
 */
export function insertWalls(doc: HouseDoc, segments: Segment[]): InsertResult {
  // Shallow copies: walls and openings are replaced, never edited, below.
  const next: HouseDoc = { ...doc, walls: { ...doc.walls }, openings: { ...doc.openings } }
  let added = false

  for (const [from, to] of segments) {
    // A segment that adds nothing must not split anything either.
    if (samePoint(from, to) || isCovered(from, to, Object.values(next.walls))) continue

    const splits = [from, to]
    for (const wall of Object.values(next.walls)) {
      if (samePoint(wall.a, wall.b)) continue
      const shared = meetingPoints(from, to, wall.a, wall.b)
      splits.push(...shared)
      if (!splitWall(next, wall, shared)) return { error: BLOCKED }
    }

    const existing = Object.values(next.walls)
    const points = orderAlong(from, to, splits)
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]]
      if (isCovered(a, b, existing)) continue
      const id = crypto.randomUUID()
      next.walls[id] = { id, a: { ...a }, b: { ...b }, bulge: 0, paint: { left: 'chalk', right: 'chalk' } }
      added = true
    }
  }

  return added ? { doc: next } : { unchanged: true }
}
