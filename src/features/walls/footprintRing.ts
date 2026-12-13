// v24 (SPEC H6): a wall's footprint on the plan, for the dashed outline Plan draws of a hanging wall.
import type { Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, leftNormalAt, pointAt, sampleCount } from './arc'

/** The wall's two faces on the plan, sampled along it as it is drawn: left face first, right face beside it. */
export function footprintFaces(wall: Wall): { left: Vec2[]; right: Vec2[] } {
  const sides = wallSides(wall)
  const n = sampleCount(wall)
  const length = arcLength(wall)
  const left: Vec2[] = []
  const right: Vec2[] = []
  for (let i = 0; i <= n; i++) {
    const along = (length * i) / n
    const c = pointAt(wall, along)
    const normal = leftNormalAt(wall, along)
    left.push({ x: c.x + normal.x * sides.left, z: c.z + normal.z * sides.left })
    right.push({ x: c.x - normal.x * sides.right, z: c.z - normal.z * sides.right })
  }
  return { left, right }
}

/** The footprint as a closed ring: down the left face, back up the right one. */
export function footprintRing(wall: Wall): Vec2[] {
  const { left, right } = footprintFaces(wall)
  return [...left, ...right.reverse()]
}
