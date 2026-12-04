// Which walls stand between the camera and the inside of the house.
import type { Id, Vec2, Wall } from '../../core/types'
import { wallLeftNormal } from './wallMath'

/** how squarely a wall's outer face must be turned to the camera before it drops */
const FACING = 0.2

function boundsCentre(walls: readonly Wall[]): Vec2 {
  const xs = walls.flatMap((w) => [w.a.x, w.b.x])
  const zs = walls.flatMap((w) => [w.a.z, w.b.z])
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}

export function cutWallIds(walls: readonly Wall[], camera: Vec2): Set<Id> {
  const cut = new Set<Id>()
  if (walls.length === 0) return cut
  const centre = boundsCentre(walls)

  for (const wall of walls) {
    const mx = (wall.a.x + wall.b.x) / 2
    const mz = (wall.a.z + wall.b.z) / 2
    // Only walls on the camera's side of the centre are in the way.
    if ((mx - centre.x) * (camera.x - centre.x) + (mz - centre.z) * (camera.z - centre.z) <= 0) continue

    const left = wallLeftNormal(wall)
    const outward = left.x * (mx - centre.x) + left.z * (mz - centre.z) < 0 ? -1 : 1
    const toCamera = Math.hypot(camera.x - mx, camera.z - mz)
    if (toCamera === 0) continue
    const facing = (outward * (left.x * (camera.x - mx) + left.z * (camera.z - mz))) / toCamera
    if (facing > FACING) cut.add(wall.id)
  }
  return cut
}
