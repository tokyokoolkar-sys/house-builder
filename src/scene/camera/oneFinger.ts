// One finger and the Orbit camera (SPEC v20 20c rule 6). Two fingers always zoom and pan. One finger turns the view
// only in Orbit, with Select armed, on empty ground; on an object, a handle or the turning ring, or under any other
// tool, it draws, selects and drags as it always did, and the camera stays where it is.
import { TOUCH } from 'three'
import { usePlacing } from '../../core/groupActions'
import { touchesDown } from '../../core/pointer'
import { useUI } from '../../core/ui'
import { ringUnder, type View } from '../group/gestures'
import type { Screen } from '../group/math'

/** Whether one finger pressed here turns the view: the same test the group gestures make for their box. */
export function fingerTurns(view: View, at: Screen): boolean {
  if (useUI.getState().tool !== 'select' || usePlacing.getState().placing) return false
  const { handle, ring, tag } = view.under(at)
  return !handle && !ring && !tag && !ringUnder(view, at)
}

interface OneFingerControls {
  touches: { ONE?: TOUCH | null; TWO?: TOUCH | null }
}

/**
 * Sets what one finger does for each press, before the controls hear it: three's OrbitControls reads `touches.ONE`
 * in its own pointerdown listener on `element`, and a capturing listener there runs first, the press's target (the
 * canvas) being inside it. Only a press on the canvas itself may turn: a label drawn over the scene sits inside the
 * wrapper too, and a press there is the label's. A mouse or pen press leaves the controls alone. Returns the remover.
 */
export function gateOneFinger(element: EventTarget, controls: OneFingerControls, view: View, canvas: EventTarget = element): () => void {
  const press = (event: Event) => {
    const { pointerType, clientX, clientY } = event as PointerEvent
    if (pointerType !== 'touch') return
    // A second finger's press is the two fingers' (TWO): the first finger's choice stands.
    if (touchesDown() > 1) return
    if (event.target === canvas && fingerTurns(view, { x: clientX, y: clientY })) controls.touches.ONE = TOUCH.ROTATE
    else delete controls.touches.ONE
  }
  element.addEventListener('pointerdown', press, { capture: true })
  return () => element.removeEventListener('pointerdown', press, { capture: true })
}
