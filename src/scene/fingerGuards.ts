// Two things a finger needs on the canvas that a mouse never did (SPEC v20 20c rule 5): a long press opens no browser
// menu and does nothing else, and a tap that lands on no node lets go of the node a finger picked.
import { fromFinger } from '../core/pointer'
import { useUI } from '../core/ui'

/**
 * Listens on the canvas's wrapper: the long press's contextmenu is cancelled for a finger only (a mouse's right click
 * goes on as before), and a finger's click on the canvas clears the picked node before the scene hears it, so a tap
 * on a node picks that one again and a tap anywhere else leaves none. Returns the remover.
 */
export function guardTouch(wrapper: EventTarget, canvas: EventTarget): () => void {
  const menu = (event: Event) => {
    if (fromFinger(event as PointerEvent)) event.preventDefault()
  }
  const tap = (event: Event) => {
    if (event.target !== canvas || !fromFinger(event as MouseEvent)) return
    if (useUI.getState().pickedNode) useUI.getState().setPickedNode(null)
  }
  wrapper.addEventListener('contextmenu', menu)
  // Capturing, so it runs before R3F's own click listener on the same wrapper.
  wrapper.addEventListener('click', tap, { capture: true })
  return () => {
    wrapper.removeEventListener('contextmenu', menu)
    wrapper.removeEventListener('click', tap, { capture: true })
  }
}
