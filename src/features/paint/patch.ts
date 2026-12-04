// The thin box of paint that shows, or will show, on one face of a wall.
import { WALL_THICKNESS } from '../../core/constants'
import type { Side, Wall } from '../../core/types'
import { wallDirection, wallLeftNormal, wallLength, wallRotationY } from '../walls/wallMath'

/** How far the paint stands off the wall face, so it never z-fights with it. */
export const PATCH_LIFT = 0.004
/** The paint is a film, not a solid: its thickness in metres. */
export const PATCH_DEPTH = 0.001

export interface PaintPatch {
  /** world centre; y is half the height, so the patch stands on the floor */
  position: [number, number, number]
  rotationY: number
  width: number
  height: number
}

/** The patch covers the wall's whole length, openings included. */
export function paintPatch(wall: Wall, side: Side, height: number): PaintPatch {
  const direction = wallDirection(wall)
  const normal = wallLeftNormal(wall)
  const sign = side === 'left' ? 1 : -1
  const offset = WALL_THICKNESS / 2 + PATCH_LIFT
  const along = wallLength(wall) / 2
  return {
    position: [
      wall.a.x + direction.x * along + sign * normal.x * offset,
      height / 2,
      wall.a.z + direction.z * along + sign * normal.z * offset,
    ],
    rotationY: wallRotationY(wall),
    width: wallLength(wall),
    height,
  }
}
