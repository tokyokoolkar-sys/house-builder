// v16: corner windows (SPEC v16 rules 9-11). Derived, never stored: every function here reads the walls' geometry
// afresh, since a junction edit may give the walls new ids. Pure, so the card, the drawing and the walker agree.
import { bottomOf, levelBase } from '../../core/levels'
import type { HouseDoc, Id, Opening, Side, Vec2, Wall } from '../../core/types'
import { arcLength, leftNormalAt, tangentAt } from '../walls/arc'
import type { OpenEnd } from '../walls/footprint'
import { frameCentre, frameDepth } from './openingModel'
import { cornerEndAt, endsAtCorners, intoWall, SAME, SLACK, spanEndsAt, type EndIndex } from './cornerEnd'
import { holesOn, standingOf } from './runs'

export { cornerEndAt, cornerEnds, endsAtCorners, heldToEnds, intoWall, pullBackFromPlainEnds, spanEndsAt, type CornerEnd, type EndIndex } from './cornerEnd'

/** Two openings that form a corner window at one corner end. */
export interface CornerPair {
  point: Vec2
  /** each opening with its wall and the end of that wall it ends at */
  members: [CornerMember, CornerMember]
}

export interface CornerMember {
  /**
   * v44: the opening as this wall cuts it (its hole, SPEC v44 F2: offset, depth and sill on this wall), with the stored
   * opening's id. On its own wall alone it is the stored opening.
   */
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

const pairsCache = new WeakMap<Map<Id, Opening[]>, CornerPair[]>()

/**
 * Every corner window in the house (SPEC v16 rule 9), found from the geometry. v44 (SPEC v44 F6): from every wall's
 * holes, so an opening that runs on along its wall pairs at the end of its run; and at both ends of a span.
 */
export function cornerPairs(doc: HouseDoc): CornerPair[] {
  const byWall = holesOn(doc)
  const cached = pairsCache.get(byWall)
  if (cached) return cached
  const pairs: CornerPair[] = []
  for (const wall of Object.values(doc.walls)) {
    for (const end of [0, 1] as const) {
      const at = (w: Wall, e: EndIndex) => (byWall.get(w.id) ?? []).filter((o) => spanEndsAt(w, o, e) && endsAtCorners(o))
      // v57: asked first, as most walls have no opening at their end, and what meets there takes longer to find.
      const own = at(wall, end)
      if (!own.length) continue
      const corner = cornerEndAt(doc, wall.id, end)
      // Each corner once: from the wall with the smaller id.
      if (!corner || corner.other.wallId < wall.id) continue
      const other = doc.walls[corner.other.wallId]
      for (const first of own) {
        for (const second of at(other, corner.other.end)) {
          if (first.id === second.id || first.fill !== second.fill) continue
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
  pairsCache.set(byWall, pairs)
  return pairs
}

/**
 * v44 (SPEC v44 F6): every opening joined to this one through corner windows, round a room, this one first; just this
 * one when it is in no pair.
 */
export function chainOf(doc: HouseDoc, id: Id): Id[] {
  const pairs = cornerPairs(doc)
  const chain = [id]
  for (let i = 0; i < chain.length; i++) {
    for (const { members } of pairs) {
      const ids = members.map((m) => m.opening.id)
      if (ids.includes(chain[i])) for (const other of ids) if (!chain.includes(other)) chain.push(other)
    }
  }
  return chain
}

/**
 * v44: the frame depth a chain of corner windows fits its glass units to: the smallest of its openings' (SPEC v34
 * rules 4, 10, carried round the chain so every mitre meets the same layers).
 */
export function chainFitDepth(doc: HouseDoc, id: Id): number | null {
  const depths = chainOf(doc, id).flatMap((each) => {
    const opening = doc.openings[each]
    const wall = opening && doc.walls[opening.wallId]
    return wall ? [frameDepth(wall, opening)] : []
  })
  return depths.length ? Math.min(...depths) : null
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
 * v44 (SPEC v44 D2, D3): the sense the opening is drawn in at a member's end: its run's (the anchor's a→b), and which
 * end of the opening that is. A member on the opening's own wall reads that wall's; one on a wall running the other
 * way, the reverse. Along the end's own tangent, so a curved half is cut where it ends.
 */
export function senseAt(doc: HouseDoc, { wall, end, opening }: CornerMember): { along: Vec2; at: 1 | -1 } {
  const t = tangentAt(wall, end === 0 ? 0 : arcLength(wall))
  const stored = doc.openings[opening.id]
  const reversed = (stored && standingOf(doc, stored).runs.flat().find((seg) => seg.wall.id === wall.id)?.reversed) ?? false
  return { along: reversed ? { x: -t.x + 0, z: -t.z + 0 } : t, at: (end === 1) !== reversed ? 1 : -1 }
}

/**
 * The mitre of a pair, for `own`: the line where the two frames' planes cross, turned along the corner's inside
 * bisector, so that both panes, frames and ledges are cut by one plane and meet with no gap or overlap.
 * v44: in the frame the opening is drawn in (`sense`: senseAt), whichever wall of its run `own` is on.
 */
export function cornerCut(own: CornerMember, twin: CornerMember, point: Vec2, sense: { along: Vec2; at: 1 | -1 }): CornerCut {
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

  const { opening } = own
  const { along, at } = sense
  const centre = { x: point.x, z: point.z }
  // The opening's centre on the line it is drawn along: its span ends at the corner point.
  const toCentre = at === 1 ? -opening.width / 2 : opening.width / 2
  centre.x += along.x * toCentre
  centre.z += along.z * toCentre
  const n = { x: along.z + 0, z: -along.x + 0 }
  // Local x is along the line (the anchor's a to b); local z is towards its right face, minus the left normal.
  const local = (v: Vec2) => ({ x: v.x * along.x + v.z * along.z, z: -(v.x * n.x + v.z * n.z) })
  const m = local({ x: meet.x - centre.x, z: meet.z - centre.z })
  const d = local(bisector)
  return { at, x: m.x, z: m.z, slope: d.x / d.z, fitDepth: pairFitDepth(own, twin) }
}

/**
 * The corner cuts of each paired opening, by id: one at each end that is a corner window's (v44: both ends may be).
 * v44: fitted to its chain's depth, so a room wrapped in windows meets the same layers at every mitre.
 */
export function cornerCuts(doc: HouseDoc): Map<Id, CornerCut[]> {
  const cuts = new Map<Id, CornerCut[]>()
  const add = (own: CornerMember, twin: CornerMember, point: Vec2) => {
    const cut = cornerCut(own, twin, point, senseAt(doc, own))
    const fit = chainFitDepth(doc, own.opening.id)
    if (fit !== null) cut.fitDepth = Math.min(cut.fitDepth ?? fit, fit)
    // One cut per end of the opening (a through-floor pair meets on both storeys, at the same place).
    const list = cuts.get(own.opening.id) ?? []
    if (!list.some((c) => c.at === cut.at)) cuts.set(own.opening.id, [...list, cut])
  }
  for (const pair of cornerPairs(doc)) {
    const [p, q] = pair.members
    add(p, q, pair.point)
    add(q, p, pair.point)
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
