// The thin box of paint that shows, or will show, on one face of a wall.
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import { distance } from '../../core/geometry'
import type { Side, Wall } from '../../core/types'
import { wallLeftNormalAt, wallPolyline } from '../walls'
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

/**
 * The paint on a curved wall: a vertical strip that follows the arc on one side.
 * Each sampled point of the arc is pushed off the wall face along the arc's normal,
 * then the line is raised from the floor to `height`, one quad per sampled segment.
 * Positions are world coordinates, so the mesh needs no transform.
 */
export function curvedPatchGeometry(wall: Wall, side: Side, height: number): BufferGeometry {
  const sign = side === 'left' ? 1 : -1
  const offset = sign * (WALL_THICKNESS / 2 + PATCH_LIFT)
  const points = wallPolyline(wall)
  const positions: number[] = []
  let along = 0
  points.forEach((point, i) => {
    if (i > 0) along += distance(points[i - 1], point)
    const normal = wallLeftNormalAt(wall, along)
    const x = point.x + normal.x * offset
    const z = point.z + normal.z * offset
    positions.push(x, 0, z, x, height, z)
  })
  const indices: number[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const bottom = 2 * i
    const top = bottom + 1
    const nextBottom = bottom + 2
    const nextTop = bottom + 3
    indices.push(bottom, nextBottom, nextTop, bottom, nextTop, top)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  return geometry
}
