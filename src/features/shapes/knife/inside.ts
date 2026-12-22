// Whether an outline lies within a face's edge (SPEC v50 rule 6), which may be any simple outline: a floor's, a roof's.
// Pure plane geometry; points on the edge are within.
import { pointInPolygon } from '../../../core/geometry'
import type { Vec2 } from '../../../core/types'

/** float noise allowed on the edge, metres */
export const EDGE_SLACK = 1e-6

function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const length2 = dx * dx + dz * dz
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2))
  return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z)
}

/** The ring's edge nearest the point, and how far it is. The first of equals. */
export function nearestEdge(ring: readonly Vec2[], p: Vec2): { edge: number; distance: number } {
  let best = { edge: 0, distance: Infinity }
  ring.forEach((a, edge) => {
    const distance = toSegment(p, a, ring[(edge + 1) % ring.length])
    if (distance < best.distance - 1e-9) best = { edge, distance }
  })
  return best
}

/** Inside the ring, on it, or no further than `slack` out of it. */
export const within = (ring: readonly Vec2[], p: Vec2, slack = EDGE_SLACK): boolean => pointInPolygon(p, ring) || nearestEdge(ring, p).distance <= slack

/** Whether the whole segment is within the ring: it may run along the edge, not cross out of it. */
export function segmentWithin(ring: readonly Vec2[], p: Vec2, q: Vec2, slack = EDGE_SLACK): boolean {
  const [dx, dz] = [q.x - p.x, q.z - p.z]
  // Where it meets the ring's edges: between two such places it is all inside or all outside, so one point tells.
  const meets = [0, 1]
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [ex, ez] = [b.x - a.x, b.z - a.z]
    const cross = dx * ez - dz * ex
    if (Math.abs(cross) < 1e-12) return
    const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / cross
    const s = ((a.x - p.x) * dz - (a.z - p.z) * dx) / cross
    if (t > 0 && t < 1 && s >= -1e-9 && s <= 1 + 1e-9) meets.push(t)
  })
  meets.sort((a, b) => a - b)
  const at = (t: number): Vec2 => ({ x: p.x + dx * t, z: p.z + dz * t })
  return within(ring, p, slack) && within(ring, q, slack) && meets.every((t, i) => i === 0 || within(ring, at((t + meets[i - 1]) / 2), slack))
}

/** Whether a closed outline lies within the ring. The ring has no holes, so its edges tell for its inside too. */
export const outlineWithin = (ring: readonly Vec2[], outline: readonly Vec2[], slack = EDGE_SLACK): boolean =>
  outline.every((p, i) => segmentWithin(ring, p, outline[(i + 1) % outline.length], slack))
