// v46 (SPEC v46 rule 10): a double-click on a point's handle (a finger's double tap) switches it Smooth or Sharp.
import type { Id } from '../../core/types'
import { usePressedTwice } from '../../scene/pressedTwice'
import { switchSmoothPoint, type SmoothPart } from './smoothEdit'

/**
 * `press` on each press of the handle, `twice` on its double-click. It switches only when this handle had both presses
 * and the house is as it was at the first: a double-click whose first click did something else (added this very point
 * with the +, moved it) switches nothing.
 */
export function useSmoothSwitch(kind: SmoothPart, id: Id, index: number) {
  const pressed = usePressedTwice()
  return {
    press: () => pressed.press(),
    twice: () => {
      if (pressed.twice()) switchSmoothPoint(kind, id, index)
    },
  }
}
