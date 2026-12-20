// v42 phase 3 (SPEC v42 R6): a railing placed on an edge with one click stays linked to that edge and follows it. Every
// commit settles the links in one place, as settleWraps settles wraps: whatever wrote the step (a drag, a paste, a delete,
// a level's height), the link holds and the railing is rewritten onto its edge, or the link drops and it stays as it is.
import { roofTopOnLevel } from '../../core/parapets'
import { putBase } from '../../core/standing'
import type { HouseDoc, Id, Railing, RailingAlong, Vec2 } from '../../core/types'
import { floorBulges } from '../floors/floorOutline'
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
}

function partOf(doc: HouseDoc, along: RailingAlong): LinkedPart | null {
  if (along.kind === 'floor') {
    const floor = doc.floors[along.id]
    // A floor's railing stands on its top; a sunken floor's at its level's floor (as "Railing on free edges" puts it).
    return floor ? { levelId: floor.levelId, nodes: floor.nodes, bulges: floorBulges(floor), smooth: floor.smooth, stand: Math.max(0, floor.height) } : null
  }
  const roof = doc.roofs[along.id]
  if (!roof || roof.style !== 'flat') return null
  return { levelId: roof.levelId, nodes: roof.nodes, bulges: roof.bulges, overhangs: roof.overhangs, smooth: roof.smooth, stand: roofTopOnLevel(doc, roof) }
}

/**
 * The points along edge `edge` of an outline, from its node to the next: an arc sampled as walls are; with overhangs
 * (a flat roof's), the edge pushed out by its own, as its parapet stands. An outline whose push folds keeps its points.
 * v46: `owner`, per edge of the outline given, the stored edge it belongs to (a resolved outline's, resolveSmooth), so
 * `edge` names a stored edge drawn as two arcs; left out, each edge is its own.
 */
export function edgePoints(nodes: readonly Vec2[], bulges: readonly number[], edge: number, overhangs?: readonly number[], owner?: readonly number[]): Vec2[] {
  const { ring, edge: drawnAt } = sampleEdges(nodes, bulges)
  const edgeAt = owner ? drawnAt.map((k) => owner[k]) : drawnAt
  const pushed = overhangs?.some((d) => d > 0) ? offsetOutline(nodes, bulges, overhangs) : ring
  const points = pushed.length === ring.length ? pushed : ring
  const first = edgeAt.indexOf(edge)
  if (first < 0) return []
  const last = edgeAt.lastIndexOf(edge)
  return [...points.slice(first, last + 1), points[(last + 1) % points.length]].map((p) => ({ x: p.x, z: p.z }))
}

/** Where a railing linked to this edge stands: its level, its points and its base; null when there is no such edge. */
export function alongEdge(doc: HouseDoc, along: RailingAlong): { levelId: Id; nodes: Vec2[]; base: number } | null {
  const part = partOf(doc, along)
  if (!part || !Number.isInteger(along.edge) || along.edge < 0 || along.edge >= part.nodes.length) return null
  // v46 (SPEC v46 rule 24): along its edge as drawn, curves through Smooth points worked out.
  const drawn = resolveSmooth([...part.nodes], [...part.bulges], part.smooth)
  const nodes = edgePoints(drawn.nodes, drawn.bulges, along.edge, part.overhangs && spreadPerEdge(part.overhangs, drawn), drawn.edge)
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
