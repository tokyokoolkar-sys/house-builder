// The pointer as a ray into the scene, for DOM events that carry no ray of their own.
import { Plane, Raycaster, Vector2, Vector3, type Camera } from 'three'
import type { Vec2 } from '../../core/types'

export function rayAt({ clientX, clientY }: { clientX: number; clientY: number }, canvas: Element, camera: Camera): Raycaster {
  const box = canvas.getBoundingClientRect()
  const raycaster = new Raycaster()
  const ndc = new Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1)
  raycaster.setFromCamera(ndc, camera)
  return raycaster
}

/** Where the ray crosses the horizontal plane at `height`, in plan. */
export function planPoint({ ray }: Raycaster, height: number): Vec2 | null {
  const hit = ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3())
  return hit && { x: hit.x, z: hit.z }
}
