// v20 (SPEC v20 rules 1 and 2): a flat roof's parapet stands on the slab's drawn edge, and follows the roof's top.
// Pure maths on the doc; the level height setter and the roof edits call carryParapets inside their commits.
import { flatEdge, offsetOutline, type FlatReach } from '../features/roofs/outline'
import { drawnRoof } from '../features/roofs/smoothPoints'
import { flatReachOf, slabArcs } from '../features/roofs/surface'
import { roundAlongside, roundsSlab } from '../features/floors/roundness'
import { levelBase, levelTop } from './levels'
import { pointInPolygon, signedArea } from './geometry'
import { putBase } from './standing'
import type { HouseDoc, Id, RoofShape, Vec2, Wall } from './types'

/** A parapet's base and nodes match its roof's top and edge this closely, metres (rule 2). */
const PARAPET_FIT = 1e-3
/** a wall this close to a roof edge's line, and parallel to it, runs along that edge (as railingRuns reads walls) */
const WALL_REACH = 0.1
/** the sine of the largest angle still taken as parallel */
const PARALLEL = 0.01

/** The top of a roof's surface (its flat slab), metres above the ground: where the level above's floor is. */
export function roofTop(doc: HouseDoc, roof: RoofShape): number {
  return levelTop(doc, roof.levelId) + roof.baseOffset + roof.slabThickness
}

/** The roof's top above its own level's base: the base a parapet on it has. */
export const roofTopOnLevel = (doc: HouseDoc, roof: RoofShape): number => roofTop(doc, roof) - levelBase(doc, roof.levelId)

/**
 * A flat roof's drawn edge, where its parapet stands (rule 1): the outline with each edge pushed out by its overhang,
 * as offsetOutline gives it (arcs sampled). With no overhang it is the nodes themselves, so a roof without one gives the
 * runs it gave before v20. R3 corners: `slab`, what the slab is pushed out by (flatReachOf): at a sharp corner on walls
 * the edge takes the slab's own decision (flatEdge), cut where the slab is cut and moved in by as much as the edge
 * sits inside the slab, so it never stands off it. Left out, or with no such corner, the edge as it always was.
 */
export function parapetEdge(roof: Pick<RoofShape, 'nodes' | 'bulges' | 'overhangs'>, slab?: FlatReach): Vec2[] {
  if (roof.overhangs.every((overhang) => overhang <= 0)) return roof.nodes.map((p) => ({ x: p.x, z: p.z }))
  if (slab?.corners?.some(Boolean)) return flatEdge(roof.nodes, roof.bulges, roof.overhangs, slab)
  return offsetOutline(roof.nodes, roof.bulges, roof.overhangs)
}

/** A flat roof's parapet edge as the doc has it: its sharp walled corners as the slab decides them (R3 corners). */
export function parapetEdgeIn(doc: HouseDoc, roof: RoofShape): Vec2[] {
  // v46 (SPEC v46 rule 6): its curves through Smooth points worked out first.
  const drawn = drawnRoof(roof)
  return parapetEdge(drawn, flatReachOf(doc, drawn))
}

/**
 * v46 (SPEC v46 rule 24): where a flat roof's parapets and the railings on its edges stand: its parapet edge, rounded
 * alongside the slab's rim when the slab rounds (roundAlongside), so they never stand off it at a rounded corner.
 * parapetsOf still finds parapets inside the square edge (the rounded line lies within it).
 */
export function parapetLineIn(doc: HouseDoc, roof: RoofShape): Vec2[] {
  const edge = parapetEdgeIn(doc, roof)
  return roundsSlab(roof) ? [...roundAlongside(edge, slabArcs(doc, roof))] : edge
}

/**
 * The walls that cover a roof's edge, moved out onto its drawn edge: a wall along edge i of the nodes (a wall of the
 * level above standing on the wall line, say) covers the overhang's edge outside it too. Walls as given are kept, so
 * one standing on the drawn edge itself covers it as well. Curved walls cover no straight run, so they are not moved.
 */
export function wallsOutToEdge(roof: Pick<RoofShape, 'nodes' | 'bulges' | 'overhangs'>, walls: readonly Wall[]): Wall[] {
  const { nodes } = roof
  // Outward is the right-hand side of each edge for a counter-clockwise outline (as offsetPolygon pushes it).
  const way = signedArea(nodes) > 0 ? 1 : -1
  const moved = nodes.flatMap((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    const push = roof.overhangs[i] ?? 0
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (push <= 0 || (roof.bulges[i] ?? 0) !== 0 || length === 0) return []
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    const out = { x: way * u.z * push, z: -way * u.x * push }
    const offLine = (p: Vec2) => Math.abs((p.x - a.x) * u.z - (p.z - a.z) * u.x)
    return walls
      .filter((w) => {
        if (w.bulge !== 0) return false
        const long = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z)
        if (long === 0) return false
        const parallel = Math.abs(u.x * (w.b.z - w.a.z) - u.z * (w.b.x - w.a.x)) / long <= PARALLEL
        return parallel && offLine(w.a) <= WALL_REACH && offLine(w.b) <= WALL_REACH
      })
      .map((w): Wall => ({ ...w, a: { x: w.a.x + out.x, z: w.a.z + out.z }, b: { x: w.b.x + out.x, z: w.b.z + out.z } }))
  })
  return [...walls, ...moved]
}

const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** Whether the point lies on the closed ring's edges, within PARAPET_FIT. */
const onRing = (p: Vec2, ring: readonly Vec2[]): boolean =>
  ring.some((a, i) => distanceToSegment(p, a, ring[(i + 1) % ring.length]) <= PARAPET_FIT)

/** Whether the point lies on or inside the closed ring (on it within PARAPET_FIT). */
const onOrInside = (p: Vec2, ring: readonly Vec2[]): boolean => onRing(p, ring) || (ring.length >= 3 && pointInPolygon(p, ring))

/**
 * A flat roof's parapets (rule 2): the railings of its level whose base is its top above the level's base (`top`, given
 * so a commit can ask with the top it had before) and whose every node lies on or inside its drawn edge. v20, widened:
 * one at the wall line under an overhang, or set in from the edge, stands on the roof all the same.
 */
export function parapetsOf(doc: HouseDoc, roof: RoofShape, top = roofTopOnLevel(doc, roof)): Id[] {
  if (roof.style !== 'flat') return []
  const edge = parapetEdgeIn(doc, roof)
  if (edge.length < 2) return []
  return Object.values(doc.railings)
    .filter((r) => r.levelId === roof.levelId && Math.abs((r.base ?? 0) - top) <= PARAPET_FIT && r.nodes.every((p) => onOrInside(p, edge)))
    .map((r) => r.id)
}

/**
 * Inside a commit that moved roof `roofId`'s top (its level's height, its baseOffset, its slab thickness): its
 * parapets' bases move by as much (rule 2), as carryStanding carries what stands on a platform. `before` is the roof's
 * top above its level's base before the change; `was` the roof as it was (its edge finds the parapets), by default
 * the draft's. A base carried below 0 stops at 0. No base is refused: the save pulls one past its bound in.
 */
export function carryParapets(draft: HouseDoc, roofId: Id, before: number, was?: RoofShape): void {
  const roof = draft.roofs[roofId]
  if (!roof) return
  const delta = roofTopOnLevel(draft, roof) - before
  if (Math.abs(delta) < 1e-9) return
  for (const id of parapetsOf(draft, was ?? roof, before)) {
    const railing = draft.railings[id]
    putBase(railing, Math.max(0, (railing.base ?? 0) + delta))
  }
}
