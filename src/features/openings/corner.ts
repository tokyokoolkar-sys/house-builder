// v16: corner windows (SPEC v16 rules 9-11). Derived, never stored: every function here reads the walls' geometry
// afresh, since a junction edit may give the walls new ids. Pure, so the card, the drawing and the walker agree.
import { bottomOf, levelBase } from '../../core/levels'
import type { HouseDoc, Id, Opening, Side, Vec2, Wall } from '../../core/types'
import { arcLength, leftNormalAt, tangentAt } from '../walls/arc'
import type { OpenEnd } from '../walls/footprint'
import { frameCentre, frameDepth } from './openingModel'
import { cornerEndAt, endOfSpan, endsAtCorners, intoWall, SAME, SLACK, type EndIndex } from './cornerEnd'

export { cornerEndAt, cornerEnds, endOfSpan, endsAtCorners, heldToEnds, intoWall, pullBackFromPlainEnds, type CornerEnd, type EndIndex } from './cornerEnd'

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
  /**
   * v34: the frame depth both halves fit their glass unit to, the smaller of the two, so their layers are the same at
   * the mitre (SPEC v34 rules 4, 10). Missing, the half's own frame depth.
   */
  fitDepth?: number
}

/** v34: the frame depth a corner pair's glass unit is fitted to: the smaller of the two halves' (SPEC v34 rules 4, 10). */
export const pairFitDepth = (a: Pick<CornerMember, 'wall' | 'opening'>, b: Pick<CornerMember, 'wall' | 'opening'>): number =>
  Math.min(frameDepth(a.wall, a.opening), frameDepth(b.wall, b.opening))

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
  return { at: own.end === 1 ? 1 : -1, x: m.x, z: m.z, slope: d.x / d.z, fitDepth: pairFitDepth(own, twin) }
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
