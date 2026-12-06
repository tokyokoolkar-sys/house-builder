// A roof outline with curved edges: edge i runs from nodes[i] to nodes[(i + 1) % n]
// and bends by bulges[i], as a wall does. Pure, and imported by the store, so it takes
// the arc maths from the walls' own module: the walls' index would bring its React
// layers, which import the store back.
import { MIN_SHAPE_NODES } from '../../core/constants'
import { distance, isSimplePolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { arcOf, polyline, type Circle } from '../walls/arc'
import { isRectangle, offsetPolygon, outerBoundary } from './geometry'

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
 */
export function offsetOutline(nodes: readonly Vec2[], bulges: readonly number[], distances: number | readonly number[]): Vec2[] {
  const { ring, edge } = sampleEdges(nodes, bulges)
  const push = edge.map((i) => (typeof distances === 'number' ? distances : (distances[i] ?? 0)))
  // An outline that is already invalid is drawn as it is, so its red preview shows what is wrong.
  if (push.every((d) => d <= 0) || !isSimplePolygon(ring)) return ring
  const grown = offsetPolygon(ring, push)
  // A narrow notch or a tight inward curve folds the offset over itself.
  return isSimplePolygon(grown) ? grown : outerBoundary(grown)
}

export { pointInPolygon } from '../../core/geometry'
