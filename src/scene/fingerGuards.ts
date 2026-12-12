// Three things a finger needs on the canvas that a mouse never did (SPEC v20 20c rules 2 and 5): a long press opens no
// browser menu and does nothing else, a pinch's click selects nothing, and a tap that lands on no node lets go of the
// node a finger picked.
import { fromFinger, setTapSurface, tapAllowed } from '../core/pointer'
import { useUI } from '../core/ui'

/**
 * Listens on the canvas's wrapper: the long press's contextmenu is cancelled for a finger only (a mouse's right click
 * goes on as before), a finger's click that ends a touch a second finger joined is stopped before R3F hears it (so no
 * object's own click selects it), and a finger's click on the canvas clears the picked node before the scene hears
 * it, so a tap on a node picks that one again and a tap anywhere else leaves none. The canvas is also the only place
 * a finger's taps pair into a double-tap. Returns the remover.
 */
export function guardTouch(wrapper: EventTarget, canvas: EventTarget): () => void {
  const menu = (event: Event) => {
    if (fromFinger(event as PointerEvent)) event.preventDefault()
  }
  const tap = (event: Event) => {
    if (!fromFinger(event as MouseEvent)) return
    // Rule 2, in one place for every object's select click: the touch was the camera's.
    if (!tapAllowed(event as MouseEvent)) {
      event.stopImmediatePropagation()
      event.stopPropagation()
      return
    }
    if (event.target !== canvas) return
    if (useUI.getState().pickedNode) useUI.getState().setPickedNode(null)
  }
  wrapper.addEventListener('contextmenu', menu)
  // Capturing, so it runs before R3F's own click listener on the same wrapper.
  wrapper.addEventListener('click', tap, { capture: true })
  const stopSurface = setTapSurface(canvas)
  return () => {
    wrapper.removeEventListener('contextmenu', menu)
    wrapper.removeEventListener('click', tap, { capture: true })
    stopSurface()
  }
}
