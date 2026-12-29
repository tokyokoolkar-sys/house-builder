// Where a handle stands, for its number (SPEC v57 rule 15).
import { Vector3, type Object3D } from 'three'

const at = new Vector3()

/** The middle of what catches the pointer, in the world; null while it is not drawn (left out of its crowd). One vector for all: read it at once. */
export function shownPlace(object: Object3D | null): Vector3 | null {
  for (let one = object; one; one = one.parent) if (!one.visible) return null
  return object && object.getWorldPosition(at)
}
