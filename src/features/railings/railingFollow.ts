// v42 phase 3 (SPEC v42 R6): a railing placed on an edge with one click stays linked to that edge and follows it. Every
// commit settles the links in one place, as settleWraps settles wraps: whatever wrote the step (a drag, a paste, a delete,
// a level's height), the link holds and the railing is rewritten onto its edge, or the link drops and it stays as it is.
import { parapetLineIn, roofTopOnLevel } from '../../core/parapets'
import { putBase } from '../../core/standing'
import type { HouseDoc, Id, Railing, RailingAlong, Vec2 } from '../../core/types'
import { floorBulges } from '../floors/floorOutline'
import { drawnOutline } from '../floors/flush'
import { roundnessOf, roundsSlab } from '../floors/roundness'
import { offsetOutline, sampleEdges } from '../roofs/outline'
import { resolveSmooth, spreadPerEdge } from '../roofs/smoothPoints'

/**
 * A linked railing lies on its edge when each of its points is this close to the edge's, metres: a paste or move rounds
 * every point to a tenth of a millimetre (placePoint), the part's nodes and the railing's arc samples each on their own.
 */
const ON_ITS_EDGE = 1e-3

interface LinkedPart {
  levelId: Id
  nodes: readonly Vec2[]
  bulges: readonly number[]
  overhangs?: readonly number[]
  /** v46: its Smooth points (SPEC v46 rule 6); absent = every point Sharp */
  smooth?: readonly boolean[]
  /** the height above its level's floor a railing on it stands at */
  stand: number
  /** v46 (SPEC v46 rule 24): its outline rounded as drawn (a floor's drawnOutline, a flat roof's parapet line), when it rounds */
  rounded?: () => Vec2[]
}

function partOf(doc: HouseDoc, along: RailingAlong): LinkedPart | null {
  if (along.kind === 'floor') {
    const floor = doc.floors[along.id]
    // A floor's railing stands on its top; a sunken floor's at its level's floor (as "Railing on free edges" puts it).
    if (!floor) return null
    const rounded = roundnessOf(floor) > 0 ? () => drawnOutline(doc, floor) : undefined
    return { levelId: floor.levelId, nodes: floor.nodes, bulges: floorBulges(floor), smooth: floor.smooth, stand: Math.max(0, floor.height), rounded }
  }
  const roof = doc.roofs[along.id]
  if (!roof || roof.style !== 'flat') return null
  const rounded = roundsSlab(roof) ? () => parapetLineIn(doc, roof) : undefined
  return { levelId: roof.levelId, nodes: roof.nodes, bulges: roof.bulges, overhangs: roof.overhangs, smooth: roof.smooth, stand: roofTopOnLevel(doc, roof), rounded }
}

/**
 * The points along edge `edge` of an outline, from its node to the next: an arc sampled as walls are; with overhangs
 * (a flat roof's), the edge pushed out by its own, as its parapet stands. An outline whose push folds keeps its points.
 * v46: `owner`, per edge of the outline given, the stored edge it belongs to (a resolved outline's, resolveSmooth), so
 * `edge` names a stored edge drawn as two arcs; left out, each edge is its own.
 */
export function edgePoints(nodes: readonly Vec2[], bulges: readonly number[], edge: number, overhangs?: readonly number[], owner?: readonly number[]): Vec2[] {
  const { points, edgeAt } = edgeRing(nodes, bulges, overhangs, owner)
  const first = edgeAt.indexOf(edge)
  if (first < 0) return []
  const last = edgeAt.lastIndexOf(edge)
  return [...points.slice(first, last + 1), points[(last + 1) % points.length]].map((p) => ({ x: p.x, z: p.z }))
}

/** The outline edgePoints reads, sampled (pushed out by its overhangs), and the stored edge each of its edges belongs to. */
function edgeRing(nodes: readonly Vec2[], bulges: readonly number[], overhangs?: readonly number[], owner?: readonly number[]): { points: Vec2[]; edgeAt: number[] } {
  const { ring, edge: drawnAt } = sampleEdges(nodes, bulges)
  const edgeAt = owner ? drawnAt.map((k) => owner[k]) : drawnAt
  const pushed = overhangs?.some((d) => d > 0) ? offsetOutline(nodes, bulges, overhangs) : ring
  return { points: pushed.length === ring.length ? pushed : ring, edgeAt }
}

/** points of a rounded outline closer than this are one (stretchAlong) */
const SAME_POINT = 1e-6
/** how far along the outline stretchAlong reads a point's owner, past a corner kept square */
const AHEAD = 1e-4

/** distance from p to the segment a-b */
function offSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const l2 = dx * dx + dz * dz
  const f = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0
  return Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f)
}

/**
 * v46 (SPEC v46 rule 24): the stretch of a rounded outline that runs along stored edge `edge` of `points` (each of
 * whose edges belongs to the stored edge `edgeAt` names): its points nearer that edge than any other, from where a
 * corner's arc is as near the edge before as this one to where it is as near the next, so the railings on two edges
 * meet halfway round the arc between them. Its longest such stretch; none when no point is nearest the edge.
 */
export function stretchAlong(rounded: readonly Vec2[], points: readonly Vec2[], edgeAt: readonly number[], edge: number): Vec2[] {
  const n = rounded.length
  if (n < 3) return []
  const toEdge = (p: Vec2, e: number) => {
    let best = Infinity
    for (let k = 0; k < points.length; k++) if (edgeAt[k] === e) best = Math.min(best, offSegment(p, points[k], points[(k + 1) % points.length]))
    return best
  }
  const nearest = (p: Vec2) => {
    let [best, owner] = [Infinity, -1]
    for (let k = 0; k < points.length; k++) {
      const d = offSegment(p, points[k], points[(k + 1) % points.length])
      if (d < best) [best, owner] = [d, edgeAt[k]]
    }
    return owner
  }
  // Each point is read a hair along the outline towards the next point it does not sit on: a corner kept square lies
  // on both its edges, and goes to the one its outline runs on next, so every edge owns a point (the last stored
  // edge between two square corners included).
  const ahead = (i: number) => {
    const p = rounded[i]
    for (let g = 1; g < n; g++) {
      const q = rounded[(i + g) % n]
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      if (length > SAME_POINT) {
        const f = Math.min(AHEAD, length / 2) / length
        return { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f }
      }
    }
    return p
  }
  const owners = rounded.map((_, i) => nearest(ahead(i)))
  if (owners.every((o) => o === edge)) return [...rounded, rounded[0]].map((p) => ({ x: p.x, z: p.z }))
  // The longest stretch of the edge's own points, walking round from one that is not its.
  const start = owners.findIndex((o) => o !== edge)
  let [best, from, length] = [0, -1, 0]
  for (let g = 1; g <= n; g++) {
    const k = (start + g) % n
    if (owners[k] === edge) {
      length++
      if (length > best) [best, from] = [length, (k - length + 1 + n) % n]
    } else length = 0
  }
  if (from < 0) return []
  // Where the outline passes from the neighbour's points to the edge's: as near the one as the other.
  const meet = (a: Vec2, b: Vec2, other: number) => {
    let [lo, hi] = [0, 1]
    for (let h = 0; h < 30; h++) {
      const mid = (lo + hi) / 2
      const p = { x: a.x + (b.x - a.x) * mid, z: a.z + (b.z - a.z) * mid }
      if (toEdge(p, edge) <= toEdge(p, other)) hi = mid
      else lo = mid
    }
    return { x: a.x + (b.x - a.x) * hi, z: a.z + (b.z - a.z) * hi }
  }
  const before = (from - 1 + n) % n
  const last = (from + best - 1) % n
  const after = (last + 1) % n
  const run = Array.from({ length: best }, (_, g) => rounded[(from + g) % n])
  const stretch = [meet(rounded[before], rounded[from], owners[before]), ...run, meet(rounded[after], rounded[last], owners[after])]
  // A meeting point on a square corner is that corner: drop the repeat, so the railing has no piece of no length.
  return stretch.filter((p, i) => i === 0 || Math.hypot(p.x - stretch[i - 1].x, p.z - stretch[i - 1].z) > SAME_POINT).map((p) => ({ x: p.x, z: p.z }))
}

/** Where a railing linked to this edge stands: its level, its points and its base; null when there is no such edge. */
export function alongEdge(doc: HouseDoc, along: RailingAlong): { levelId: Id; nodes: Vec2[]; base: number } | null {
  const part = partOf(doc, along)
  if (!part || !Number.isInteger(along.edge) || along.edge < 0 || along.edge >= part.nodes.length) return null
  // v46 (SPEC v46 rule 24): along its edge as drawn, curves through Smooth points worked out.
  const drawn = resolveSmooth([...part.nodes], [...part.bulges], part.smooth)
  const overhangs = part.overhangs && spreadPerEdge(part.overhangs, drawn)
  let nodes = edgePoints(drawn.nodes, drawn.bulges, along.edge, overhangs, drawn.edge)
  // v46 (SPEC v46 rule 24): on a part that rounds, its stretch of the rounded outline.
  if (part.rounded && nodes.length >= 2) {
    const { points, edgeAt } = edgeRing(drawn.nodes, drawn.bulges, overhangs, drawn.edge)
    const stretch = stretchAlong(part.rounded(), points, edgeAt, along.edge)
    if (stretch.length >= 2) nodes = stretch
  }
  return nodes.length >= 2 ? { levelId: part.levelId, nodes, base: part.stand } : null
}

const samePoints = (a: readonly Vec2[], b: readonly Vec2[], within = ON_ITS_EDGE): boolean =>
  a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i].x) <= within && Math.abs(p.z - b[i].z) <= within)

/** The edge's points in the railing's own direction: a railing mirrored with its floor runs its edge the other way. */
function inItsDirection(edge: Vec2[], railing: readonly Vec2[]): Vec2[] {
  const [a, b] = [edge[0], edge[edge.length - 1]]
  const [p, q] = [railing[0], railing[railing.length - 1]]
  const d = (u: Vec2, v: Vec2) => Math.hypot(u.x - v.x, u.z - v.z)
  return d(a, p) + d(b, q) <= d(a, q) + d(b, p) ? edge : [...edge].reverse()
}

/**
 * Inside a commit, after its change: each linked railing of `draft` follows its edge (SPEC v42 R6). The link drops,
 * leaving the railing as it is, when its part is gone (or no longer a flat roof), is on another level, or its point count
 * changed in this step; and when the railing itself was placed or moved in this step anywhere but on its edge. Otherwise
 * its points are rewritten onto the edge, and its base onto the part's top when that moved in this step.
 */
export function followEdges(prev: HouseDoc | null, draft: HouseDoc): void {
  for (const railing of Object.values(draft.railings) as Railing[]) {
    const along = railing.along
    if (!along) continue
    const target = alongEdge(draft, along)
    const now = partOf(draft, along)
    const before = prev ? partOf(prev, along) : null
    if (!target || !now || target.levelId !== railing.levelId || (before && before.nodes.length !== now.nodes.length)) {
      delete railing.along
      continue
    }
    const points = inItsDirection(target.nodes, railing.nodes)
    const was = prev?.railings[railing.id]
    if (!was || !samePoints(was.nodes, railing.nodes)) {
      // Placed, pasted or dragged in this step: it stays linked only where it lies on its edge, and then lies on it
      // exactly (a paste's rounding gone). A doc being opened (no step before it) is only checked: nothing moves.
      if (!samePoints(points, railing.nodes)) delete railing.along
      else if (prev) railing.nodes = points
      continue
    }
    if (!samePoints(points, railing.nodes, 1e-12)) railing.nodes = points
    // Its part's top moved: it goes with it, keeping how far above that top it stood (as carryParapets does; set, not
    // added, so a commit that carried it already is not carried twice).
    if (before && Math.abs(before.stand - now.stand) > 1e-9) putBase(railing, now.stand + ((was.base ?? 0) - before.stand))
  }
}
