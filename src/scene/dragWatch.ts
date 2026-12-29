// Whether something in the scene is being dragged: for what beside it is out of sight meanwhile (SPEC v55 rule 37, v57 rule 15).
import { Mesh, type Material, type Object3D } from 'three'
import type { RootState } from '@react-three/fiber'
import { clickSlop } from '../core/pointer'
import { useGroupDrag } from './group/gestures'

/** The plane under everything that takes the presses on empty ground (GroundCatcher): unseen, and the scene's own child. */
const isGround = (object: Object3D) => object.parent?.parent === null && object instanceof Mesh && !(object.material as Material).visible

/** Whether something in the scene but the ground holds the pointer: an arrow, a point, or the thing by its body. */
function heldIn(captured: ReadonlyMap<number, ReadonlyMap<Object3D, unknown>>): boolean {
  for (const held of captured.values()) for (const object of held.keys()) if (!isGround(object)) return true
  return false
}

/** To be asked every frame: a press that has not moved yet may still be a click. */
export function createDragWatch(): (state: Pick<RootState, 'internal' | 'pointer' | 'size'>) => boolean {
  let press: { x: number; y: number } | null = null
  let dragged = false
  return ({ internal, pointer, size }) => {
    const held = heldIn(internal.capturedMap)
    if (!held) press = null
    else press ??= { x: pointer.x, y: pointer.y }
    const travelled = press ? Math.hypot(((pointer.x - press.x) * size.width) / 2, ((pointer.y - press.y) * size.height) / 2) : 0
    dragged = travelled > clickSlop() || (dragged && held) || useGroupDrag.getState().drag !== null
    return dragged
  }
}
