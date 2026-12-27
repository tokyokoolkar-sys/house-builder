// What the railings of every sort do with a pointer, whatever they select (SPEC v55 rule 46).
import type { ThreeEvent } from '@react-three/fiber'
import { clickSlop } from '../../core/pointer'
import type { Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { isHandle } from '../../scene/isHandle'
import { railingAround } from './nearby'

/** A click on a railing selects this; a drag that began on it does not. */
export const selects = (selection: Selection) => (event: ThreeEvent<MouseEvent>) => {
  if (event.delta > clickSlop()) return
  event.stopPropagation()
  useUI.getState().setSelection(selection)
}

/** A press on a railing is not one on the stair behind it, which would move. A handle behind it, drawn over it, keeps its press. */
export function keepsPress(event: ThreeEvent<PointerEvent>): void {
  if (event.button !== 0 || event.intersections.some(({ object }) => isHandle(object) && !railingAround(object))) return
  event.stopPropagation()
}
