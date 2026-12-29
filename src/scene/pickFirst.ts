// How a handle takes the pointer: drawn over everything, so picked before everything.
import { Mesh, Vector3, type Intersection, type Object3D, type Raycaster } from 'three'

const centre = new Vector3()

/** Whether an object is drawn: neither it nor anything it hangs from is hidden. */
function isShown(object: Object3D | null): boolean {
  return object === null || (object.visible && isShown(object.parent))
}

/**
 * A handle's `raycast`: among handles the one whose centre the pointer is nearest to wins. One left out of its crowd (handleCrowd) is
 * not caught either: three.js casts rays at what is hidden as well.
 */
export function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  if (!isShown(this)) return
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}
