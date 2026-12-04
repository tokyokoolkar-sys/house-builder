// Directions and sides of a wall. Paint and openings use these too.
import { distance } from '../../core/geometry'
import type { Id, Side, Vec2, Wall } from '../../core/types'

export interface WallHit {
  wallId: Id
  /** metres from a, the hit projected onto the wall axis, within [0, length] */
  along: number
  /** hit height */
  y: number
  side: Side
  /** where the pointer hit, on the x/z plane */
  point: Vec2
}

export const wallLength = (wall: Wall): number => distance(wall.a, wall.b)

/** Unit vector a→b; zero for a zero-length wall. */
export function wallDirection({ a, b }: Wall): Vec2 {
  const length = distance(a, b) || 1
  return { x: (b.x - a.x) / length + 0, z: (b.z - a.z) / length + 0 }
}

/** Unit vector out of the wall's "left" side: normalize(b.z - a.z, -(b.x - a.x)). */
export function wallLeftNormal(wall: Wall): Vec2 {
  const { x, z } = wallDirection(wall)
  // "+ 0" turns -0 into 0.
  return { x: z + 0, z: -x + 0 }
}

/** rotation.y that lays a mesh's local +x along the wall, so local -z faces left. */
export function wallRotationY(wall: Wall): number {
  const { x, z } = wallDirection(wall)
  return Math.atan2(-z, x)
}

export function wallHit(wall: Wall, hit: { x: number; y: number; z: number }): WallHit {
  const direction = wallDirection(wall)
  const left = wallLeftNormal(wall)
  const dx = hit.x - wall.a.x
  const dz = hit.z - wall.a.z
  return {
    wallId: wall.id,
    along: Math.min(wallLength(wall), Math.max(0, dx * direction.x + dz * direction.z)),
    y: hit.y,
    side: dx * left.x + dz * left.z > 0 ? 'left' : 'right',
    point: { x: hit.x, z: hit.z },
  }
}
