// Points and segments on the x/z plane, shared by wall insertion and room tracing.
import { distance } from '../../core/geometry'
import type { Vec2 } from '../../core/types'

/** points closer than this are the same point */
export const TOLERANCE = 1e-6

/** Equal for points that count as the same one, so it can key a Map. */
export const pointKey = (p: Vec2) => `${Math.round(p.x / TOLERANCE) + 0},${Math.round(p.z / TOLERANCE) + 0}`

/** The keys of the cells round p's own: a point a hair from it can have one of these. */
export const keysBeside = (p: Vec2): string[] => {
  const [i, k] = [Math.round(p.x / TOLERANCE), Math.round(p.z / TOLERANCE)]
  return [-1, 0, 1].flatMap((di) => [-1, 0, 1].flatMap((dk) => (di || dk ? [`${i + di + 0},${k + dk + 0}`] : [])))
}

export const samePoint = (p: Vec2, q: Vec2) => pointKey(p) === pointKey(q)

/** Metres from a to the projection of p on the line a→b. a and b must differ. */
export function distanceAlong(a: Vec2, b: Vec2, p: Vec2): number {
  return ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / distance(a, b)
}

function distanceFromLine(a: Vec2, b: Vec2, p: Vec2): number {
  return Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / distance(a, b)
}

/** True when p is on the closed segment a–b. */
function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  if (distanceFromLine(a, b, p) > TOLERANCE) return false
  const along = distanceAlong(a, b, p)
  return along >= -TOLERANCE && along <= distance(a, b) + TOLERANCE
}

/** Rounds away the float noise of an intersection, so grid crossings stay on the grid. */
const clean = (v: number) => Math.round(v * 1e9) / 1e9 + 0

/** Where two non-parallel segments cross or touch, else null. */
function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const denominator = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x)
  if (Math.abs(denominator) < TOLERANCE) return null
  const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / denominator
  const point = { x: clean(a.x + (b.x - a.x) * t), z: clean(a.z + (b.z - a.z) * t) }
  return onSegment(a, b, point) && onSegment(c, d, point) ? point : null
}

/**
 * Every point that segments a–b and c–d have to be split at to meet only at
 * ends: each one's ends that lie on the other, and where they cross. All of
 * them are on both segments. May repeat a point.
 */
export function meetingPoints(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2[] {
  const points = [c, d].filter((p) => onSegment(a, b, p))
  points.push(...[a, b].filter((p) => onSegment(c, d, p)))
  const cross = crossing(a, b, c, d)
  if (cross) points.push(cross)
  return points
}

/** `points` (all on a–b) in order from a to b, each only once. */
export function orderAlong(a: Vec2, b: Vec2, points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((p, q) => distanceAlong(a, b, p) - distanceAlong(a, b, q))
  // By distance, not by key: two keys can differ for points a hair apart.
  return sorted.filter((p, i) => i === 0 || distanceAlong(a, b, p) - distanceAlong(a, b, sorted[i - 1]) > TOLERANCE)
}

/** True when the collinear segments among `others` together cover all of a–b. */
export function isCovered(a: Vec2, b: Vec2, others: readonly { a: Vec2; b: Vec2 }[]): boolean {
  const spans = others
    .filter((o) => distanceFromLine(a, b, o.a) <= TOLERANCE && distanceFromLine(a, b, o.b) <= TOLERANCE)
    .map((o) => [distanceAlong(a, b, o.a), distanceAlong(a, b, o.b)].sort((p, q) => p - q))
    .sort(([p], [q]) => p - q)
  let reached = 0
  for (const [from, to] of spans) {
    if (from > reached + TOLERANCE) break
    reached = Math.max(reached, to)
  }
  return reached >= distance(a, b) - TOLERANCE
}
