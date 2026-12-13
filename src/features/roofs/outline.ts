// A roof outline with curved edges: edge i runs from nodes[i] to nodes[(i + 1) % n]
// and bends by bulges[i], as a wall does. Pure, and imported by the store, so it takes
// the arc maths from the walls' own module: the walls' index would bring its React
// layers, which import the store back.
import { MIN_SHAPE_NODES, WALL_THICKNESS } from '../../core/constants'
import { distance, isSimplePolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { arcOf, polyline, type Circle } from '../walls/arc'
import type { EdgeFace } from './edgeSupports'
import { isRectangle, offsetCuts, offsetPolygon, outerBoundary, type CornerCover } from './geometry'

const SAME_POINT = 1e-6
/** how far two arcs' centres and radii may differ and still be one circle */
const CIRCLE_TOLERANCE = 0.01
/** radians the arcs may miss a full turn by */
const TURN_TOLERANCE = 0.05
/** a bulge snapped to a wall's may pass the half circle of an edge whose ends are a centimetre off */
const BULGE_SLACK = 0.01

export const edgeOf = (nodes: readonly Vec2[], bulges: readonly number[], i: number) => ({
  a: nodes[i],
  b: nodes[(i + 1) % nodes.length],
  bulge: bulges[i] ?? 0,
})

/** The outline as a ring of points: arcs sampled as walls are, each point once. */
export function sampleOutline(nodes: readonly Vec2[], bulges: readonly number[]): Vec2[] {
  const ring = nodes.flatMap((_, i) => polyline(edgeOf(nodes, bulges, i)).slice(0, -1))
  // Two nodes dragged onto one another would otherwise leave a zero-length side.
  return ring.filter((p, i) => distance(p, ring[(i + ring.length - 1) % ring.length]) > SAME_POINT)
}

/**
 * The outline as a ring of points like sampleOutline, and for each point the edge whose side starts
 * there: ring[k] to ring[k + 1] lies on edge `edge[k]`. A point another sits on is dropped, not the
 * one after it, so the side that goes on keeps its own edge.
 */
export function sampleEdges(nodes: readonly Vec2[], bulges: readonly number[]): { ring: Vec2[]; edge: number[] } {
  const all = nodes.flatMap((_, i) => polyline(edgeOf(nodes, bulges, i)).slice(0, -1).map((p) => ({ p, edge: i })))
  const kept = all.filter(({ p }, k) => distance(p, all[(k + 1) % all.length].p) > SAME_POINT)
  return { ring: kept.map(({ p }) => p), edge: kept.map(({ edge }) => edge) }
}

/**
 * A usable outline: at least 3 nodes, or 2 joined by two curved edges; no edge
 * bent past a half circle; and the drawn shape neither crosses itself nor is flat.
 */
export function isSimpleOutline(nodes: readonly Vec2[], bulges: readonly number[]): boolean {
  const round = nodes.length === 2 && bulges[0] !== 0 && bulges[1] !== 0
  if (nodes.length < MIN_SHAPE_NODES && !round) return false
  const tooBent = nodes.some((_, i) => {
    const { a, b, bulge } = edgeOf(nodes, bulges, i)
    return Math.abs(bulge) > distance(a, b) / 2 + BULGE_SLACK
  })
  return !tooBent && isSimplePolygon(sampleOutline(nodes, bulges))
}

export const isStraightRectangle = (nodes: readonly Vec2[], bulges: readonly number[]): boolean =>
  bulges.every((bulge) => bulge === 0) && isRectangle(nodes)

/** The circle the outline is, when every edge is an arc of one circle and together they go round it once. */
export function circleOf(nodes: readonly Vec2[], bulges: readonly number[]): Circle | null {
  if (nodes.length < 2) return null
  const arcs = nodes.map((_, i) => arcOf(edgeOf(nodes, bulges, i)))
  const first = arcs[0]
  if (!first) return null
  let turned = 0
  for (const arc of arcs) {
    if (!arc) return null
    if (distance(arc.center, first.center) > CIRCLE_TOLERANCE) return null
    if (Math.abs(arc.radius - first.radius) > CIRCLE_TOLERANCE) return null
    // Signed, so arcs that go out and come back cancel instead of adding up to a turn.
    turned += arc.sweep
  }
  if (Math.abs(Math.abs(turned) - 2 * Math.PI) > TURN_TOLERANCE) return null
  return { center: first.center, radius: first.radius }
}

/** The bulges left when a node goes: the two edges that met there become one straight edge. */
export function joinBulges(bulges: readonly number[], index: number): number[] {
  const kept = bulges.filter((_, i) => i !== index)
  kept[(index - 1 + kept.length) % kept.length] = 0
  return kept
}

/** The overhangs left when a node goes: the two edges that met there become one, with the earlier edge's. */
export function joinOverhangs(overhangs: readonly number[], index: number): number[] {
  // The earlier edge, index - 1, keeps its place; the later one, index, is the one that goes.
  // At node 0 the earlier edge is the last, and removing the first leaves it the last still.
  return overhangs.filter((_, i) => i !== index)
}

/**
 * The outline with each edge pushed out by its own distance (one number: all alike). Arcs are
 * sampled first, so they stay round, and every sample of an edge takes that edge's distance.
 * R3 corners: `covers`, per node, what a flat roof's sharp walled corner must cover (offsetPolygon); left out, none.
 */
export function offsetOutline(
  nodes: readonly Vec2[],
  bulges: readonly number[],
  distances: number | readonly number[],
  covers?: readonly (CornerCover | null | undefined)[],
): Vec2[] {
  const { ring, edge } = sampleEdges(nodes, bulges)
  const push = edge.map((i) => (typeof distances === 'number' ? distances : (distances[i] ?? 0)))
  // An outline that is already invalid is drawn as it is, so its red preview shows what is wrong.
  if (push.every((d) => d <= 0) || !isSimplePolygon(ring)) return ring
  const grown = covers?.some(Boolean) ? offsetPolygon(ring, push, coversOnRing(nodes, ring, edge, covers)) : offsetPolygon(ring, push)
  // A narrow notch or a tight inward curve folds the offset over itself.
  return isSimplePolygon(grown) ? grown : outerBoundary(grown)
}

/** Per point of the sampled ring, the cover of the node it is: the first sample of the node's edge, when that is the node itself. */
function coversOnRing<T>(nodes: readonly Vec2[], ring: readonly Vec2[], edge: readonly number[], covers: readonly (T | null | undefined)[]): (T | undefined)[] {
  const onRing: (T | undefined)[] = ring.map(() => undefined)
  nodes.forEach((p, i) => {
    const k = edge.indexOf(i)
    if (k >= 0 && distance(ring[k], p) <= SAME_POINT) onRing[k] = covers[i] ?? undefined
  })
  return onRing
}

/**
 * R3 corners: per node, the reach along its bisector the outline offsetOutline gives cuts that corner at, or null where
 * the corner is as it always was (offsetCuts).
 */
function outlineCuts(nodes: readonly Vec2[], bulges: readonly number[], distances: readonly number[], covers: readonly (CornerCover | null)[]): (number | null)[] {
  const { ring, edge } = sampleEdges(nodes, bulges)
  const push = edge.map((i) => distances[i] ?? 0)
  if (push.every((d) => d <= 0) || !isSimplePolygon(ring)) return nodes.map(() => null)
  const cuts = offsetCuts(ring, push, coversOnRing(nodes, ring, edge, covers))
  return nodes.map((p, i) => {
    const k = edge.indexOf(i)
    return k >= 0 && distance(ring[k], p) <= SAME_POINT ? cuts[k] : null
  })
}

/** Half a plain wall: where every pitched edge's outer face was until R2, so an edge whose face is here does not move. */
const HALF_WALL = WALL_THICKNESS / 2

/** What a flat roof's outline is pushed out by, besides its overhangs; left out, a plain wall under every edge. */
export interface FlatReach {
  /** per edge, how far out from the drawn line the face of what holds it up lies (`edgeSupports`) */
  supports?: readonly number[]
  /** metres every edge reaches past its overhang (a hung roof's HUNG_ROOF_PROUD) */
  proud?: number
  /** R3 corners: per node, the corners of the walls' joined corner there when both its edges stand on walls (`flatCornerWalls`) */
  corners?: readonly (readonly Vec2[] | null)[]
}

/**
 * A flat roof's outline, the one place that decides it: the mesh, the surface, the walker and the railings' rim all
 * read it, and the parapets' drawn edge takes its corners from it (flatEdge). Each edge is pushed out by its overhang
 * from its support's face, and by `proud` more. R3 corners: where both edges at a convex corner sharper than a right
 * angle stand on walls, the corner is not bevelled short of the walls' corner: every point of the walls' joined corner
 * at that node lies at least the smaller of the two overhangs (and the proud) inside the outline. A plain bevel that
 * already keeps them so is as it was; otherwise the corner is cut that clearance past the furthest wall point along
 * the corner's bisector. With no corners the outline is exactly what it always was.
 */
export function flatOutline(nodes: readonly Vec2[], bulges: readonly number[], overhangs: readonly number[], reach: FlatReach = {}): Vec2[] {
  const { distances, covers } = flatCovers(nodes, overhangs, reach)
  return covers ? offsetOutline(nodes, bulges, distances, covers) : offsetOutline(nodes, bulges, distances)
}

/** The slab's push per edge, and per node what its corner must cover (none at all when no corner has walls to cover). */
function flatCovers(nodes: readonly Vec2[], overhangs: readonly number[], reach: FlatReach): { distances: number[]; covers?: (CornerCover | null)[] } {
  const { supports, proud = 0, corners } = reach
  const distances = overhangs.map((overhang, i) => overhang + (supports?.[i] ?? HALF_WALL) + proud)
  if (!corners?.some(Boolean)) return { distances }
  const count = nodes.length
  const covers = nodes.map((_, i): CornerCover | null => {
    const points = corners[i]
    if (!points) return null
    const smaller = Math.min(overhangs[(i - 1 + count) % count] ?? 0, overhangs[i] ?? 0)
    return { points, clearance: smaller + proud }
  })
  return { distances, covers }
}

/**
 * A flat roof's drawn edge, where its parapets and free-edge railings stand: each edge pushed out by its overhang
 * alone. R3 corners: it makes the slab's own decision at every corner, never one of its own, so it never stands off
 * the slab: where flatOutline cuts a corner, the edge is cut on the line through that corner square to the same
 * bisector, moved in by as much as the edge's lines sit inside the slab's (the nearer of the two); where the slab's
 * corner is plain, so is the edge's.
 */
export function flatEdge(nodes: readonly Vec2[], bulges: readonly number[], overhangs: readonly number[], reach: FlatReach = {}): Vec2[] {
  const { distances, covers } = flatCovers(nodes, overhangs, reach)
  if (!covers) return offsetOutline(nodes, bulges, overhangs)
  const cuts = outlineCuts(nodes, bulges, distances, covers)
  const count = nodes.length
  const edgeCovers = cuts.map((cut, i): CornerCover | null => {
    if (cut === null) return null
    const before = (i - 1 + count) % count
    const inset = Math.max(0, Math.min(distances[before] - (overhangs[before] ?? 0), distances[i] - (overhangs[i] ?? 0)))
    return { points: [], clearance: 0, cut: cut - inset }
  })
  return edgeCovers.some(Boolean) ? offsetOutline(nodes, bulges, overhangs, edgeCovers) : offsetOutline(nodes, bulges, overhangs)
}
/** a move smaller than this (m) is none */
const NO_MOVE = 1e-9
/**
 * neighbouring normals that turn by less than 45 degrees cross too far out: both edges take the larger move. Strictly
 * less, by more than float noise, so a corner of exactly 45 degrees (a regular octagon's) is never shallow, whichever
 * way its last bit rounds: the cosine of 45 degrees less a hair.
 */
const SHALLOW = Math.cos(Math.PI / 4 - 1e-9)

/**
 * How far each edge's line moves out to its wall's outer face (SPEC R2 rule P1), `outer - 0.075`, with the shallow-corner
 * rule (P4): edges whose normals turn by less than 45 degrees all take the largest move among them, as their lines would
 * otherwise cross far out. Null when no edge moves, so a roof on plain walls is built exactly as before.
 */
export function faceMoves(nodes: readonly Vec2[], faces?: readonly EdgeFace[]): number[] | null {
  if (!faces || faces.length !== nodes.length) return null
  const moves = faces.map((face) => face.outer - HALF_WALL)
  if (moves.every((move) => Math.abs(move) < NO_MOVE)) return null
  const count = nodes.length
  const normal = (i: number) => {
    const a = nodes[i]
    const b = nodes[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
  }
  const normals = nodes.map((_, i) => normal(i))
  // Spread the larger move round each run of shallow corners until nothing changes (at most once round the ring).
  for (let pass = 0, changed = true; changed && pass <= count; pass++) {
    changed = false
    for (let k = 0; k < count; k++) {
      const [before, after] = [(k + count - 1) % count, k]
      if (normals[before].x * normals[after].x + normals[before].z * normals[after].z <= SHALLOW) continue
      const larger = Math.max(moves[before], moves[after])
      if (moves[before] !== larger || moves[after] !== larger) {
        moves[before] = moves[after] = larger
        changed = true
      }
    }
  }
  return moves
}

/**
 * Per edge, how far out of the drawn line the outer face the roof is really built on lies: `0.075 + move`, the move
 * `faceMoves` gives (after the shallow-corner rule, so a thin wall in a run of shallow corners reads its neighbour's
 * face, as the builders do). Each edge's own `outer` when nothing moves; none without faces. Every consumer that
 * measures from an eave's face reads this, never `faces[i].outer` itself.
 */
export function effectiveOuters(nodes: readonly Vec2[], faces?: readonly EdgeFace[]): number[] | undefined {
  if (!faces) return undefined
  const moves = faceMoves(nodes, faces)
  return moves ? moves.map((move) => HALF_WALL + move) : faces.map((face) => face.outer)
}

/**
 * The face outline of a pitched roof (SPEC R2 rule P1): the drawn outline with each edge's line moved out to the outer
 * face of the wall that holds it (`faces[i].outer` out of the drawn line, `faceMoves`), each corner where the two moved
 * lines cross, as a hip's eave corners are found. When no edge moves it is `nodes` itself, the same array, so every
 * builder, cache key and float stays as it was. Straight edges only: the styles built on it have no curves.
 */
export function faceOutline(nodes: readonly Vec2[], faces?: readonly EdgeFace[]): Vec2[] {
  const moves = faceMoves(nodes, faces)
  // The very array, never copied: callers and caches compare it by identity.
  if (!moves) return nodes as Vec2[]
  const count = nodes.length
  let twice = 0
  nodes.forEach((a, i) => (twice += a.x * nodes[(i + 1) % count].z - nodes[(i + 1) % count].x * a.z))
  const way = twice > 0 ? 1 : -1
  const lines = nodes.map((a, i) => {
    const b = nodes[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const inward = { x: (-way * (b.z - a.z)) / length, z: (way * (b.x - a.x)) / length }
    // The moved line: inward·x = eave.
    return { inward, eave: inward.x * a.x + inward.z * a.z - moves[i] }
  })
  return nodes.map((node, k) => {
    const before = lines[(k + count - 1) % count]
    const after = lines[k]
    const det = before.inward.x * after.inward.z - before.inward.z * after.inward.x
    // Two edges on one line (their moves made equal by the shallow rule): the corner goes straight out.
    if (Math.abs(det) < 1e-9) {
      const by = after.eave - (after.inward.x * node.x + after.inward.z * node.z)
      return { x: node.x + after.inward.x * by, z: node.z + after.inward.z * by }
    }
    return {
      x: (before.eave * after.inward.z - after.eave * before.inward.z) / det,
      z: (before.inward.x * after.eave - after.inward.x * before.eave) / det,
    }
  })
}

export { pointInPolygon } from '../../core/geometry'
