// Where a wall's faces are. Every rule that needs a wall's thickness reads it here (v12: thickness per
// wall, and a body that may sit off its drawn line). Pure.
import { WALL_THICKNESS } from './constants'
import type { Side, Vec2, Wall } from './types'

/** The thinnest and thickest a wall may be, metres (SPEC v12). */
export const WALL_THICKNESS_MIN = 0.05
export const WALL_THICKNESS_MAX = 0.6

type Sized = Pick<Wall, 'thickness' | 'offset'>

/** The wall's whole thickness in metres; a wall that never had one set is WALL_THICKNESS. */
export const wallThickness = (wall: Sized): number => wall.thickness ?? WALL_THICKNESS

/**
 * How far each face lies from the wall's drawn line, in metres, never below 0. `left` is the face on the
 * left of a→b. A centred wall has half its thickness each side; `offset` moves the body towards the left.
 */
export function wallSides(wall: Sized): Record<Side, number> {
  const half = wallThickness(wall) / 2
  const offset = wall.offset ?? 0
  return { left: Math.max(0, half + offset), right: Math.max(0, half - offset) }
}

/** The farther of the two faces from the line: how far the wall reaches either way at most. */
export const wallReach = (wall: Sized): number => {
  const { left, right } = wallSides(wall)
  return Math.max(left, right)
}

/** How far the wall's face on the side that `direction` points to lies from its line (a straight wall's). */
export function faceToward(wall: Pick<Wall, 'a' | 'b' | 'thickness' | 'offset'>, direction: Vec2): number {
  // The left normal of a→b, as in walls/arc.ts.
  const left = { x: wall.b.z - wall.a.z, z: -(wall.b.x - wall.a.x) }
  const sides = wallSides(wall)
  return left.x * direction.x + left.z * direction.z > 0 ? sides.left : sides.right
}

/** True when the wall is today's: WALL_THICKNESS, centred on its line. */
export const isPlainWall = (wall: Sized): boolean =>
  (wall.thickness === undefined || wall.thickness === WALL_THICKNESS) && !wall.offset

/** A straight wall's two faces as segments: left of a→b first, then right. Null for a curved or zero-length wall. */
export function straightFaces(
  wall: Pick<Wall, 'id' | 'a' | 'b' | 'bulge' | 'thickness' | 'offset'>,
): [left: [Vec2, Vec2], right: [Vec2, Vec2]] | null {
  if (wall.bulge !== 0) return null
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  if (length === 0) return null
  const sides = wallSides(wall)
  // The left normal of a→b on the x/z plane, as in walls/arc.ts.
  const n = { x: (wall.b.z - wall.a.z) / length, z: -(wall.b.x - wall.a.x) / length }
  const shift = (p: Vec2, s: number): Vec2 => ({ x: p.x + n.x * s, z: p.z + n.z * s })
  return [
    [shift(wall.a, sides.left), shift(wall.b, sides.left)],
    [shift(wall.a, -sides.right), shift(wall.b, -sides.right)],
  ]
}
