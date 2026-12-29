// A place of the world on the page, in CSS pixels.
import type { Camera, Vector3 } from 'three'

export interface ViewSize {
  width: number
  height: number
  left: number
  top: number
}

/** Puts `from` on screen, into `into`; false when it is behind the camera. */
export function toScreen(from: Vector3, camera: Camera, size: ViewSize, into: Vector3): boolean {
  into.copy(from).applyMatrix4(camera.matrixWorldInverse)
  if (into.z > 0) return false
  into.applyMatrix4(camera.projectionMatrix)
  into.set(size.left + ((into.x + 1) / 2) * size.width, size.top + ((1 - into.y) / 2) * size.height, 0)
  return true
}
