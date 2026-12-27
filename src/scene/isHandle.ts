import { Mesh, type Object3D } from 'three'

/**
 * Handles are drawn over everything: either they are painted without a depth test, or (the stair's
 * turn button) they push their own way to the front of the ray with a raycast of their own.
 */
export function isHandle(object: Object3D): boolean {
  if (!(object instanceof Mesh)) return false
  if (Object.hasOwn(object, 'raycast') && object.raycast !== Mesh.prototype.raycast) return true
  const material = Array.isArray(object.material) ? object.material[0] : object.material
  return material.depthTest === false
}
