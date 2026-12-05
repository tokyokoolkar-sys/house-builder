// A roof outline with curved edges: edge i runs from nodes[i] to nodes[(i + 1) % n]
// and bends by bulges[i], as a wall does. Pure, and imported by the store, so it takes
// the arc maths from the walls' own module: the walls' index would bring its React
// layers, which import the store back.
import { MIN_SHAPE_NODES } from '../../core/constants'
import { distance, isSimplePolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { arcOf, polyline, type Circle } from '../walls/arc'
import { isRectangle, offsetPolygon, removeLoops } from './geometry'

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

/** The outline pushed out by the overhang. Arcs are sampled first, so they stay round. */
export function offsetOutline(nodes: readonly Vec2[], bulges: readonly number[], overhang: number): Vec2[] {
  const ring = sampleOutline(nodes, bulges)
  if (overhang <= 0) return ring
  const grown = offsetPolygon(ring, overhang)
  // A narrow notch or a tight inward curve folds the offset over itself. An outline that
  // is already invalid is left as it is, so its red preview still shows what is wrong.
  return isSimplePolygon(ring) ? removeLoops(grown, Math.sign(signedArea(ring))) : grown
}

/** Even-odd rule: a ray towards +x crosses the boundary an odd number of times from inside. */
export function pointInPolygon(p: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside
  })
  return inside
}
