// Which walls stand between the camera and the inside of the house.
import type { Id, Vec2, Wall } from '../../core/types'
import { curveBounds } from './arc'
import { wallLeftNormalAt, wallLength, wallMidpoint } from './wallMath'

/** how squarely a wall's outer face must be turned to the camera before it drops */
const FACING = 0.2

function boundsCentre(walls: readonly Wall[]): Vec2 {
  const bounds = walls.map(curveBounds)
  return {
    x: (Math.min(...bounds.map((b) => b.minX)) + Math.max(...bounds.map((b) => b.maxX))) / 2,
    z: (Math.min(...bounds.map((b) => b.minZ)) + Math.max(...bounds.map((b) => b.maxZ))) / 2,
  }
}

export function cutWallIds(walls: readonly Wall[], camera: Vec2): Set<Id> {
  const cut = new Set<Id>()
  if (walls.length === 0) return cut
  const centre = boundsCentre(walls)

  for (const wall of walls) {
    // A curved wall is one piece, judged at the middle of its arc.
    const { x: mx, z: mz } = wallMidpoint(wall)
    // Only walls on the camera's side of the centre are in the way.
    if ((mx - centre.x) * (camera.x - centre.x) + (mz - centre.z) * (camera.z - centre.z) <= 0) continue

    const left = wallLeftNormalAt(wall, wallLength(wall) / 2)
    const outward = left.x * (mx - centre.x) + left.z * (mz - centre.z) < 0 ? -1 : 1
    const toCamera = Math.hypot(camera.x - mx, camera.z - mz)
    if (toCamera === 0) continue
    const facing = (outward * (left.x * (camera.x - mx) + left.z * (camera.z - mz))) / toCamera
    if (facing > FACING) cut.add(wall.id)
  }
  return cut
}
