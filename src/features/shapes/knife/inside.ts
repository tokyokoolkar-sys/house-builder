// Where an outline may lie on a face (SPEC v50 rules 6, 11): within its edge, which may be any simple outline (a floor's,
// a roof's) or several side by side (a slope drawn in parts), and clear of what stands on it. Pure plane geometry; points
// on the edge are within.
import { pointInPolygon } from '../../../core/geometry'
import type { Vec2 } from '../../../core/types'

/** float noise allowed on the edge, metres */
export const EDGE_SLACK = 1e-6

/** Where an outline may lie. */
export interface Rim {
  /** the face's outline; more than one for a face drawn in parts, which meet along their sides */
  rings: readonly Vec2[][]
  /** what stands on it (dormers): no outline over any of these */
  taken?: readonly Vec2[][]
}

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

/** Inside a ring, on it, or no further than `slack` out of it. */
const inRing = (ring: readonly Vec2[], p: Vec2, slack: number): boolean => pointInPolygon(p, ring) || nearestEdge(ring, p).distance <= slack
/** Inside a ring by more than `slack`. */
const deepIn = (ring: readonly Vec2[], p: Vec2, slack: number): boolean => pointInPolygon(p, ring) && nearestEdge(ring, p).distance > slack

/** On the face, its edge included, and clear of what stands on it. */
export const within = ({ rings, taken = [] }: Rim, p: Vec2, slack = EDGE_SLACK): boolean =>
  rings.some((ring) => inRing(ring, p, slack)) && !taken.some((ring) => deepIn(ring, p, slack))

/** Whether the whole segment is within the rim: it may run along an edge, not cross out of one. */
export function segmentWithin(rim: Rim, p: Vec2, q: Vec2, slack = EDGE_SLACK): boolean {
  const [dx, dz] = [q.x - p.x, q.z - p.z]
  // Where it meets the rings' edges: between two such places it is all inside or all outside, so one point tells.
  const meets = [0, 1]
  for (const ring of [...rim.rings, ...(rim.taken ?? [])]) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      const [ex, ez] = [b.x - a.x, b.z - a.z]
      const cross = dx * ez - dz * ex
      if (Math.abs(cross) < 1e-12) return
      const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / cross
      const s = ((a.x - p.x) * dz - (a.z - p.z) * dx) / cross
      if (t > 0 && t < 1 && s >= -1e-9 && s <= 1 + 1e-9) meets.push(t)
    })
  }
  meets.sort((a, b) => a - b)
  const at = (t: number): Vec2 => ({ x: p.x + dx * t, z: p.z + dz * t })
  return within(rim, p, slack) && within(rim, q, slack) && meets.every((t, i) => i === 0 || within(rim, at((t + meets[i - 1]) / 2), slack))
}

/**
 * Whether a closed outline lies within the rim. The rings have no holes, so its edges tell for its inside too; only
 * something standing wholly inside the outline is met by none of them.
 */
export const outlineWithin = (rim: Rim, outline: readonly Vec2[], slack = EDGE_SLACK): boolean =>
  outline.every((p, i) => segmentWithin(rim, p, outline[(i + 1) % outline.length], slack)) &&
  !(rim.taken ?? []).some((ring) => ring.some((p) => deepIn(outline, p, slack)))
