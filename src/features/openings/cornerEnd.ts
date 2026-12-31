// v16: corner ends (SPEC v16 rules 9-11), apart from the drawing so the store and the wall edits can use them
// without pulling in the opening meshes' model. Pure; read from the walls' geometry afresh every time. v44 (SPEC v44
// F6): curved walls too, up to just under straight, and an opening may end at both of its wall's ends.
import { CORNER_ANGLE_MAX, CORNER_ANGLE_MIN, OPENING_END_MARGIN, OPENING_MIN_SIZE } from '../../core/constants'
import { openingShape, swings } from '../../core/openingShape'
import type { HouseDoc, Id, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { arcLength, tangentAt } from '../walls/arc'

/** ends, points and heights this close are the same (SPEC v16 rule 9: 1 mm) */
export const SAME = 0.001
export const SLACK = 1e-9

/** 0 is a wall's a end, 1 its b end. */
export type EndIndex = 0 | 1

/** A wall end where exactly two walls meet at an inside angle from CORNER_ANGLE_MIN to under CORNER_ANGLE_MAX. */
export interface CornerEnd {
  wallId: Id
  end: EndIndex
  point: Vec2
  /** the other wall's end at the same point */
  other: { wallId: Id; end: EndIndex }
  /** the inside angle between the two walls, degrees */
  angle: number
}

export const endPoint = (wall: Wall, end: EndIndex): Vec2 => (end === 0 ? wall.a : wall.b)
export const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= SAME + SLACK
export const straight = (wall: Wall) => Math.abs(wall.bulge) <= SLACK

/** One end of one wall. */
export interface WallEnd {
  wall: Wall
  end: EndIndex
}

const cellKey = (levelId: Id, p: Vec2, dx = 0, dz = 0) => `${levelId}|${Math.round(p.x * 100) + dx}|${Math.round(p.z * 100) + dz}`
const endsCache = new WeakMap<Record<Id, Wall>, { list: Wall[]; index: Map<string, WallEnd[]> }>()

/**
 * v44: every wall end, by level and by 1 cm cell, so the ends meeting at a point are found without a scan. Built again
 * whenever a wall was added, removed or replaced since (a working copy changed between two reads).
 */
function endsIndex(walls: Record<Id, Wall>): Map<string, WallEnd[]> {
  const list = Object.values(walls)
  const cached = endsCache.get(walls)
  if (cached && cached.list.length === list.length && cached.list.every((wall, i) => wall === list[i])) return cached.index
  const index = new Map<string, WallEnd[]>()
  for (const wall of list) {
    for (const end of [0, 1] as const) {
      const key = cellKey(wall.levelId, endPoint(wall, end))
      index.set(key, [...(index.get(key) ?? []), { wall, end }])
    }
  }
  endsCache.set(walls, { list, index })
  return index
}

/** v44: the wall ends of a level within 1 mm of a point, the wall's own included. */
export function endsAt(walls: Record<Id, Wall>, levelId: Id, p: Vec2): WallEnd[] {
  const index = endsIndex(walls)
  const found: WallEnd[] = []
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) for (const one of index.get(cellKey(levelId, p, dx, dz)) ?? []) if (near(endPoint(one.wall, one.end), p)) found.push(one)
  }
  return found
}

/** The direction from a wall's end into its body. */
export function intoWall(wall: Wall, end: EndIndex): Vec2 {
  const t = tangentAt(wall, end === 0 ? 0 : arcLength(wall))
  return end === 0 ? t : { x: -t.x, z: -t.z }
}

/** The wall's end there, if it is a corner end; null otherwise. */
export function cornerEndAt(doc: Pick<HouseDoc, 'walls'>, wallId: Id, end: EndIndex): CornerEnd | null {
  const wall = doc.walls[wallId]
  if (!wall) return null
  const point = endPoint(wall, end)
  const meeting = endsAt(doc.walls, wall.levelId, point)
  if (meeting.length !== 2) return null
  const other = meeting.find((m) => m.wall.id !== wall.id)
  if (!other) return null
  // Read from the two walls' directions at the end, a curve's tangent there (SPEC v44 F6).
  const [p, q] = [intoWall(wall, end), intoWall(other.wall, other.end)]
  const angle = (Math.acos(Math.max(-1, Math.min(1, p.x * q.x + p.z * q.z))) * 180) / Math.PI
  if (angle < CORNER_ANGLE_MIN - 1e-6 || angle > CORNER_ANGLE_MAX - 1e-6) return null
  return { wallId, end, point: { ...point }, other: { wallId: other.wall.id, end: other.end }, angle }
}

/** Both ends of a wall, each a corner end or null. */
export const cornerEnds = (doc: Pick<HouseDoc, 'walls'>, wallId: Id): [CornerEnd | null, CornerEnd | null] => [
  cornerEndAt(doc, wallId, 0),
  cornerEndAt(doc, wallId, 1),
]

/**
 * Whether an opening's span ends exactly (within 1 mm) at this end of its wall. v44: a span may end at both (v16 read
 * only the a end of a span from end to end: the bug that kept a room from being wrapped in windows).
 */
export function spanEndsAt(wall: Wall, { offset, width }: Pick<Opening, 'offset' | 'width'>, end: EndIndex): boolean {
  return end === 0 ? Math.abs(offset - width / 2) <= SAME + SLACK : Math.abs(offset + width / 2 - arcLength(wall)) <= SAME + SLACK
}

/** Whether an opening may end exactly at a corner end, as rect glass or a bare hole may (SPEC v16 rule 11). v57: a glass door that swings may not (rule 50). */
export const endsAtCorners = (spec: OpeningSpec & Pick<Opening, 'glazing' | 'glass'>): boolean =>
  (spec.fill === 'glass' || spec.fill === 'none') && openingShape(spec) === 'rect' && !swings(spec)

/**
 * The openings of a wall whose length went from `before` to `after` with its ends in new places: one that ended at
 * an end still ends exactly there, as a junction move keeps it.
 */
export function heldToEnds(openings: readonly Opening[], before: number, after: number): Opening[] {
  return openings.map((o) => {
    const atA = Math.abs(o.offset - o.width / 2) <= SAME
    const atB = Math.abs(o.offset + o.width / 2 - before) <= SAME
    // v44: one from end to end keeps both, as wide as the wall now is.
    if (atA && atB) return { ...o, offset: after / 2, width: after }
    if (atA) return { ...o, offset: o.width / 2 }
    if (atB) return { ...o, offset: after - o.width / 2 }
    return o
  })
}

/**
 * Openings left at a wall end that is no longer a corner end (deleting the neighbour, a third wall drawn into the
 * corner, a heal, a junction move) are pulled back to OPENING_END_MARGIN in the same commit: the other end stays,
 * and one that would come under the opening minimum moves along instead. `before` is the house before the edit.
 * Changes `doc` in place; an opening of an old house never ends at a corner end, so it is untouched.
 */
export function pullBackFromPlainEnds(doc: Pick<HouseDoc, 'walls' | 'openings'>, before: Pick<HouseDoc, 'walls'>): void {
  // Only an end that was a corner end before lets go: a split or a wall end made by this edit keeps its openings as
  // the rules found them.
  const lost = (wall: Wall, end: EndIndex) => !cornerEndAt(doc, wall.id, end) && wasCornerEnd(before, wall.levelId, endPoint(wall, end))
  for (const opening of Object.values(doc.openings)) {
    const wall = doc.walls[opening.wallId]
    if (!wall || !endsAtCorners(opening)) continue
    const length = arcLength(wall)
    let start = opening.offset - opening.width / 2
    let end = opening.offset + opening.width / 2
    const atA = Math.abs(start) <= SAME && lost(wall, 0)
    const atB = Math.abs(end - length) <= SAME && lost(wall, 1)
    if (!atA && !atB) continue
    if (atA) start = OPENING_END_MARGIN
    if (atB) end = length - OPENING_END_MARGIN
    if (end - start < OPENING_MIN_SIZE - SLACK) {
      // Too small to shrink: the whole opening moves off the end instead.
      const width = opening.width
      if (atA && atB) [start, end] = [length / 2 - width / 2, length / 2 + width / 2]
      else if (atA) end = start + width
      else start = end - width
    }
    doc.openings[opening.id] = { ...opening, offset: (start + end) / 2, width: end - start }
  }
}

/** Whether some wall of `levelId` had a corner end at `point`. */
function wasCornerEnd(doc: Pick<HouseDoc, 'walls'>, levelId: Id, point: Vec2): boolean {
  return Object.values(doc.walls).some(
    (wall) => wall.levelId === levelId && ([0, 1] as const).some((end) => near(endPoint(wall, end), point) && cornerEndAt(doc, wall.id, end) !== null),
  )
}
