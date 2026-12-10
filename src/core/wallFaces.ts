// Where a wall's faces are. Every rule that needs a wall's thickness reads it here, so a
// settable thickness (roadmap A2) changes one function. Pure.
import { WALL_THICKNESS } from './constants'
import type { Vec2, Wall } from './types'

/**
 * How far each face lies from the wall's drawn line, in metres. Every wall is WALL_THICKNESS today; the
 * wall is passed so per-wall thickness (roadmap A2) changes only this function.
 */
export function wallHalfThickness(wall: Pick<Wall, 'id'>): number {
  void wall
  return WALL_THICKNESS / 2
}

/** A straight wall's two faces as segments: left of a→b first, then right. Null for a curved or zero-length wall. */
export function straightFaces(wall: Pick<Wall, 'id' | 'a' | 'b' | 'bulge'>): [left: [Vec2, Vec2], right: [Vec2, Vec2]] | null {
  if (wall.bulge !== 0) return null
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  if (length === 0) return null
  const half = wallHalfThickness(wall)
  // The left normal of a→b on the x/z plane, as in walls/arc.ts.
  const n = { x: (wall.b.z - wall.a.z) / length, z: -(wall.b.x - wall.a.x) / length }
  const shift = (p: Vec2, s: number): Vec2 => ({ x: p.x + n.x * half * s, z: p.z + n.z * half * s })
  return [
    [shift(wall.a, 1), shift(wall.b, 1)],
    [shift(wall.a, -1), shift(wall.b, -1)],
  ]
}
