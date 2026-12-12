// Where Walk's first click lands (SPEC v14 rule 9). View mode turns R3F's pointer events off, so the rig casts its
// own ray at the house's meshes.
import { Plane, Raycaster, Vector3, type Camera, type Mesh, type Object3D, type Vector2 } from 'three'

const ground = new Plane(new Vector3(0, 1, 0), 0)
const raycaster = new Raycaster()

/** Whether the object and everything holding it is drawn. */
function shown(object: Object3D | null): boolean {
  for (let o = object; o; o = o.parent) if (!o.visible) return false
  return true
}

/** Where a click at this point of the view (-1..1 each way) meets the house: the nearest drawn mesh, else the ground. */
export function pointUnder(camera: Camera, scene: Object3D, at: Vector2): Vector3 | null {
  raycaster.setFromCamera(at, camera)
  const hit = raycaster.intersectObjects(scene.children, true).find((one) => (one.object as Mesh).isMesh && shown(one.object))
  if (hit) return hit.point.clone()
  return raycaster.ray.intersectPlane(ground, new Vector3())
}
