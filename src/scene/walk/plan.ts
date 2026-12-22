// Flat outlines on the plan for the walker (SPEC v14 rule 10): whether a circle (the walker's body seen from above)
// overlaps one, and which way and how far to push it out. Pure numbers; an outline may be concave and have holes.
import { pointInPolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'

/** the side of the squares a pitched roof is read in, metres (meets.ts) */
export const ROOF_CELL = 0.25

/** An outline with the holes cut out of it, and the box round it (for a quick no). */
export interface Area {
  outline: Vec2[]
  holes: Vec2[][]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export function area(outline: readonly Vec2[], holes: readonly (readonly Vec2[])[] = []): Area {
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  return {
    outline: [...outline],
    holes: holes.map((hole) => [...hole]),
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  }
}

/** Whether the point is in the outline and in none of its holes. */
export const inArea = (a: Area, p: Vec2): boolean => pointInPolygon(p, a.outline) && !a.holes.some((hole) => pointInPolygon(p, hole))

/** The nearest point on any edge of the outline or its holes, and how far it is. */
function nearestEdge(a: Area, p: Vec2): { point: Vec2; distance: number; from: Vec2; to: Vec2 } {
  let best = { point: p, distance: Infinity, from: p, to: p }
  for (const ring of [a.outline, ...a.holes]) {
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % ring.length]
      const dx = to.x - from.x
      const dz = to.z - from.z
      const long = dx * dx + dz * dz
      const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.z - from.z) * dz) / long))
      const point = { x: from.x + dx * t, z: from.z + dz * t }
      const distance = Math.hypot(p.x - point.x, p.z - point.z)
      if (distance < best.distance) best = { point, distance, from, to }
    })
  }
  return best
}

/** closer than this to an edge, a point is on it */
const ON_EDGE = 1e-9

const outsideBox = (a: Area, p: Vec2, r: number) => p.x < a.minX - r || p.x > a.maxX + r || p.z < a.minZ - r || p.z > a.maxZ + r

/** Whether a circle of radius r at p overlaps the area (radius 0: whether p is in it). */
export function overlaps(a: Area, p: Vec2, r: number): boolean {
  if (outsideBox(a, p, r)) return false
  if (inArea(a, p)) return true
  // A centre right on an edge overlaps, as a body standing half over it does.
  const { distance } = nearestEdge(a, p)
  return distance < ON_EDGE || (r > 0 && distance < r)
}

/** The way out for a circle overlapping the area: a unit direction and how far along it, or null when it is clear. */
export function pushOut(a: Area, p: Vec2, r: number): { x: number; z: number; depth: number } | null {
  if (outsideBox(a, p, r)) return null
  const { point, distance, from, to } = nearestEdge(a, p)
  // Right on an edge there is no way from the centre to the edge: out along the edge's own normal, by the radius.
  if (distance < ON_EDGE) {
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    if (length === 0) return null
    let n = { x: -(to.z - from.z) / length, z: (to.x - from.x) / length }
    if (inArea(a, { x: p.x + n.x * ON_EDGE * 10, z: p.z + n.z * ON_EDGE * 10 })) n = { x: -n.x, z: -n.z }
    return { ...n, depth: r }
  }
  const inside = inArea(a, p)
  if (!inside && distance >= r) return null
  // Outside, away from the nearest edge until the circle just touches it; inside, across that edge and on by r.
  const sign = inside ? 1 : -1
  return { x: (sign * (point.x - p.x)) / distance, z: (sign * (point.z - p.z)) / distance, depth: inside ? distance + r : r - distance }
}
