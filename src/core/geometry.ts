import { MIN_SHAPE_NODES } from './constants'
import type { Vec2 } from './types'

const EPSILON = 1e-9

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.z - a.z)
}

/** The point `metres` from a towards b. */
export function pointAlong(a: Vec2, b: Vec2, metres: number): Vec2 {
  const length = distance(a, b)
  const t = length === 0 ? 0 : metres / length
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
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

/** Shoelace area on the x/z plane; the sign follows the winding. */
export function signedArea(nodes: readonly Vec2[]): number {
  let twice = 0
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    const b = nodes[(i + 1) % nodes.length]
    twice += a.x * b.z - b.x * a.z
  }
  return twice / 2
}

/** > 0 when c is on one side of a→b, < 0 on the other, 0 when collinear. */
function side(a: Vec2, b: Vec2, c: Vec2): number {
  const cross = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
  return Math.abs(cross) < EPSILON ? 0 : Math.sign(cross)
}

/** For a point already known to be collinear with a–b. */
function withinBounds(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - EPSILON &&
    p.x <= Math.max(a.x, b.x) + EPSILON &&
    p.z >= Math.min(a.z, b.z) - EPSILON &&
    p.z <= Math.max(a.z, b.z) + EPSILON
  )
}

/** True when the closed segments share at least one point. */
export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = side(a, b, c)
  const d2 = side(a, b, d)
  const d3 = side(c, d, a)
  const d4 = side(c, d, b)
  if (d1 * d2 < 0 && d3 * d4 < 0) return true
  return (
    (d1 === 0 && withinBounds(a, b, c)) ||
    (d2 === 0 && withinBounds(a, b, d)) ||
    (d3 === 0 && withinBounds(c, d, a)) ||
    (d4 === 0 && withinBounds(c, d, b))
  )
}

/**
 * The shared validity rule for floor and roof outlines: at least 3 nodes,
 * non-zero area, and no edge crossing, touching or doubling back over another.
 */
export function isSimplePolygon(nodes: readonly Vec2[]): boolean {
  const count = nodes.length
  if (count < MIN_SHAPE_NODES || Math.abs(signedArea(nodes)) < EPSILON) return false
  // A point off the plan (NaN, infinite) makes no outline, and would upset the sweep's order below.
  if (!nodes.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))) return false

  for (let i = 0; i < count; i++) {
    const a = nodes[i]
    const b = nodes[(i + 1) % count]
    const next = nodes[(i + 2) % count]
    if (distance(a, b) < EPSILON) return false
    // Neighbouring edges share node b; they overlap only if the path turns straight back.
    const dot = (a.x - b.x) * (next.x - b.x) + (a.z - b.z) * (next.z - b.z)
    if (side(a, b, next) === 0 && dot > 0) return false
  }
  // Edges that are not neighbours must not meet at all. Only edges whose boxes overlap can (segmentsIntersect allows
  // EPSILON either way), so they are found by a sweep along x: a rounded outline has thousands of points (v46).
  const end = (i: number) => nodes[(i + 1) % count]
  const lowX = (i: number) => Math.min(nodes[i].x, end(i).x)
  const order = Array.from({ length: count }, (_, i) => i).sort((p, q) => lowX(p) - lowX(q))
  const open: number[] = []
  for (const i of order) {
    const [a, b] = [nodes[i], end(i)]
    const [x0, z0, z1] = [lowX(i) - 2 * EPSILON, Math.min(a.z, b.z) - 2 * EPSILON, Math.max(a.z, b.z) + 2 * EPSILON]
    let kept = 0
    for (const j of open) if (Math.max(nodes[j].x, end(j).x) >= x0) open[kept++] = j
    open.length = kept
    for (const j of open) {
      const gap = Math.abs(i - j)
      if (gap === 1 || gap === count - 1) continue
      const [c, d] = [nodes[j], end(j)]
      if (Math.max(c.z, d.z) < z0 || Math.min(c.z, d.z) > z1) continue
      if (segmentsIntersect(a, b, c, d)) return false
    }
    open.push(i)
  }
  return true
}
