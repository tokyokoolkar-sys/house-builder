// v16: corner windows (SPEC v16 rules 9-11). Derived, never stored: every function here reads the walls' geometry
// afresh, since a junction edit may give the walls new ids. Pure, so the card, the drawing and the walker agree.
import { CORNER_ANGLE_MAX, CORNER_ANGLE_MIN } from '../../core/constants'
import { bottomOf, levelBase } from '../../core/levels'
import { openingShape } from '../../core/openingShape'
import type { HouseDoc, Id, Opening, OpeningSpec, Side, Vec2, Wall } from '../../core/types'
import { arcLength, leftNormalAt, tangentAt } from '../walls/arc'
import type { OpenEnd } from '../walls/footprint'
import { frameCentre } from './openingModel'

/** ends, points and heights this close are the same (SPEC v16 rule 9: 1 mm) */
const SAME = 0.001
const SLACK = 1e-9

/** 0 is a wall's a end, 1 its b end. */
export type EndIndex = 0 | 1

/** A wall end where exactly two straight walls meet at an inside angle in CORNER_ANGLE_MIN..CORNER_ANGLE_MAX. */
export interface CornerEnd {
  wallId: Id
  end: EndIndex
  point: Vec2
  /** the other wall's end at the same point */
  other: { wallId: Id; end: EndIndex }
  /** the inside angle between the two walls, degrees */
  angle: number
}

/** Two openings that form a corner window at one corner end. */
export interface CornerPair {
  point: Vec2
  /** each opening with its wall and the end of that wall it ends at */
  members: [CornerMember, CornerMember]
}

export interface CornerMember {
  opening: Opening
  wall: Wall
  end: EndIndex
}

const endPoint = (wall: Wall, end: EndIndex) => (end === 0 ? wall.a : wall.b)
const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= SAME + SLACK
const straight = (wall: Wall) => Math.abs(wall.bulge) <= SLACK

/** The direction from a wall's end into its body. */
export function intoWall(wall: Wall, end: EndIndex): Vec2 {
  const t = tangentAt(wall, end === 0 ? 0 : arcLength(wall))
  return end === 0 ? t : { x: -t.x, z: -t.z }
}

/** The wall's end there, if it is a corner end; null otherwise. */
export function cornerEndAt(doc: Pick<HouseDoc, 'walls'>, wallId: Id, end: EndIndex): CornerEnd | null {
  const wall = doc.walls[wallId]
  if (!wall || !straight(wall)) return null
  const point = endPoint(wall, end)
  const meeting: { wall: Wall; end: EndIndex }[] = []
  for (const other of Object.values(doc.walls)) {
    if (other.levelId !== wall.levelId) continue
    if (near(other.a, point)) meeting.push({ wall: other, end: 0 })
    else if (near(other.b, point)) meeting.push({ wall: other, end: 1 })
  }
  if (meeting.length !== 2) return null
  const other = meeting.find((m) => m.wall.id !== wall.id)
  if (!other || !straight(other.wall)) return null
  const [p, q] = [intoWall(wall, end), intoWall(other.wall, other.end)]
  const angle = (Math.acos(Math.max(-1, Math.min(1, p.x * q.x + p.z * q.z))) * 180) / Math.PI
  if (angle < CORNER_ANGLE_MIN - 1e-6 || angle > CORNER_ANGLE_MAX + 1e-6) return null
  return { wallId, end, point: { ...point }, other: { wallId: other.wall.id, end: other.end }, angle }
}

/** Both ends of a wall, each a corner end or null. */
export const cornerEnds = (doc: Pick<HouseDoc, 'walls'>, wallId: Id): [CornerEnd | null, CornerEnd | null] => [
  cornerEndAt(doc, wallId, 0),
  cornerEndAt(doc, wallId, 1),
]

/** The end of its wall an opening's span ends at exactly (within 1 mm), or null. */
export function endOfSpan(wall: Wall, { offset, width }: Pick<Opening, 'offset' | 'width'>): EndIndex | null {
  if (Math.abs(offset - width / 2) <= SAME + SLACK) return 0
  if (Math.abs(offset + width / 2 - arcLength(wall)) <= SAME + SLACK) return 1
  return null
}

/** Whether an opening may end exactly at a corner end, as rect glass or a bare hole may (SPEC v16 rule 11). */
export const endsAtCorners = (spec: Pick<OpeningSpec, 'fill' | 'shape'>): boolean =>
  (spec.fill === 'glass' || spec.fill === 'none') && openingShape(spec as OpeningSpec) === 'rect'

/** Metres above the lot of an opening's sill: its level's base, its wall's base, and its own sill. */
export const worldSill = (doc: Pick<HouseDoc, 'levels'>, wall: Wall, sill: number): number => levelBase(doc, wall.levelId) + bottomOf(wall) + sill

/** Where an opening's depth sits at a corner: on the corner's convex side (outer), its concave side (inner), or the middle. */
export function depthAtCorner(wall: Wall, end: EndIndex, other: Vec2, depth: Opening['depth']): 'outer' | 'inner' | 'middle' {
  if (depth !== 'left' && depth !== 'right') return 'middle'
  return depth === innerSide(wall, end, other) ? 'inner' : 'outer'
}

/** The face of the wall that looks into the corner, towards the other wall (`other`: its direction from the corner). */
export function innerSide(wall: Wall, end: EndIndex, other: Vec2): Side {
  const n = leftNormalAt(wall, end === 0 ? 0 : arcLength(wall))
  return n.x * other.x + n.z * other.z > 0 ? 'left' : 'right'
}

/** Every corner window in the house (SPEC v16 rule 9), found from the geometry. */
export function cornerPairs(doc: HouseDoc): CornerPair[] {
  const byWall = new Map<Id, Opening[]>()
  for (const opening of Object.values(doc.openings)) byWall.set(opening.wallId, [...(byWall.get(opening.wallId) ?? []), opening])
  const pairs: CornerPair[] = []
  for (const wall of Object.values(doc.walls)) {
    for (const end of [0, 1] as const) {
      const corner = cornerEndAt(doc, wall.id, end)
      // Each corner once: from the wall with the smaller id.
      if (!corner || corner.other.wallId < wall.id) continue
      const other = doc.walls[corner.other.wallId]
      const at = (w: Wall, e: EndIndex) => (byWall.get(w.id) ?? []).filter((o) => endOfSpan(w, o) === e && endsAtCorners(o))
      for (const first of at(wall, end)) {
        for (const second of at(other, corner.other.end)) {
          if (first.fill !== second.fill) continue
          const [s1, s2] = [worldSill(doc, wall, first.sill), worldSill(doc, other, second.sill)]
          if (Math.abs(s1 - s2) > SAME + SLACK || Math.abs(s1 + first.height - (s2 + second.height)) > SAME + SLACK) continue
          const sides = [
            depthAtCorner(wall, end, intoWall(other, corner.other.end), first.depth),
            depthAtCorner(other, corner.other.end, intoWall(wall, end), second.depth),
          ]
          if (sides[0] !== sides[1]) continue
          pairs.push({
            point: corner.point,
            members: [
              { opening: first, wall, end },
              { opening: second, wall: other, end: corner.other.end },
            ],
          })
        }
      }
    }
  }
  return pairs
}

/** The pair an opening is in, and its twin there; null when it is in none. */
export function pairOf(doc: HouseDoc, id: Id): { pair: CornerPair; own: CornerMember; twin: CornerMember } | null {
  for (const pair of cornerPairs(doc)) {
    const i = pair.members.findIndex((m) => m.opening.id === id)
    if (i >= 0) return { pair, own: pair.members[i], twin: pair.members[1 - i] }
  }
  return null
}

/**
 * Where a paired opening's frame and glass stop at the corner, in the opening's own frame (x along its wall from
 * its centre, z across towards the right face): the plane through `x`, `z` whose ends move `slope` along x for each
 * metre across. `at` is the corner's side, +1 at the b end and -1 at the a end.
 */
export interface CornerCut {
  at: 1 | -1
  x: number
  z: number
  slope: number
}

/**
 * The mitre of a pair, for `own`: the line where the two frames' planes cross, turned along the corner's inside
 * bisector, so that both panes, frames and ledges are cut by one plane and meet with no gap or overlap.
 */
export function cornerCut(own: CornerMember, twin: CornerMember, point: Vec2): CornerCut {
  const frameLine = ({ wall, end, opening }: CornerMember) => {
    const n = leftNormalAt(wall, end === 0 ? 0 : arcLength(wall))
    const c = frameCentre(wall, opening)
    return { p: { x: point.x + n.x * c, z: point.z + n.z * c }, d: intoWall(wall, end) }
  }
  const [a, b] = [frameLine(own), frameLine(twin)]
  const det = a.d.x * b.d.z - a.d.z * b.d.x
  const t = ((b.p.x - a.p.x) * b.d.z - (b.p.z - a.p.z) * b.d.x) / det
  const meet = { x: a.p.x + a.d.x * t, z: a.p.z + a.d.z * t }
  const bisector = { x: a.d.x + b.d.x, z: a.d.z + b.d.z }

  const { wall, opening } = own
  const centre = { x: point.x, z: point.z }
  // The opening's centre on the wall's line: its span ends at the corner point.
  const along = tangentAt(wall, opening.offset)
  const toCentre = own.end === 1 ? -opening.width / 2 : opening.width / 2
  centre.x += along.x * toCentre
  centre.z += along.z * toCentre
  const n = leftNormalAt(wall, opening.offset)
  // Local x is along the wall (a to b); local z is towards the right face, minus the left normal.
  const local = (v: Vec2) => ({ x: v.x * along.x + v.z * along.z, z: -(v.x * n.x + v.z * n.z) })
  const m = local({ x: meet.x - centre.x, z: meet.z - centre.z })
  const d = local(bisector)
  return { at: own.end === 1 ? 1 : -1, x: m.x, z: m.z, slope: d.x / d.z }
}

/** The corner cut of each paired opening, by id. */
export function cornerCuts(doc: HouseDoc): Map<Id, CornerCut> {
  const cuts = new Map<Id, CornerCut>()
  for (const pair of cornerPairs(doc)) {
    const [p, q] = pair.members
    cuts.set(p.opening.id, cornerCut(p, q, pair.point))
    cuts.set(q.opening.id, cornerCut(q, p, pair.point))
  }
  return cuts
}


/** For each wall with a corner window, the stretch of each end its corner block is cut out over (SPEC v16 rule 10). */
export function openCornerEnds(doc: HouseDoc, pairs: readonly CornerPair[] = cornerPairs(doc)): Map<Id, OpenEnd[]> {
  const open = new Map<Id, OpenEnd[]>()
  for (const { members } of pairs) {
    for (const { wall, end, opening } of members) {
      open.set(wall.id, [...(open.get(wall.id) ?? []), { end, bottom: opening.sill, top: opening.sill + opening.height }])
    }
  }
  return open
}
