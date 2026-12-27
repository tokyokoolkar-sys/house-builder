// v55 (SPEC v55 rules 40 and 51): whether the scene is pressed, for Esc, which then belongs to what that press began; and the
// presses with the hand empty, which close the strip.
import { usePlacing } from '../../core/groupActions'
import { clickSlop, tapAllowed } from '../../core/pointer'
import { useUI } from '../../core/ui'
import { closeStrip } from './barStore'

/** the left button's or a finger's press on the scene, while it lasts */
let press: PointerEvent | null = null

export const scenePressed = (): boolean => press !== null

const handEmpty = () => useUI.getState().tool === 'select' && !usePlacing.getState().placing

/** Listens on the window for as long as the page is; gives back what stops it. */
export function watchScene(): () => void {
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof HTMLCanvasElement)) return
    press = event
    // A finger closes it only by a tap, for with one it turns the view.
    if (event.pointerType !== 'touch' && handEmpty()) closeStrip()
  }
  // By the buttons still down and not by the one an event names: with two of them pressed, letting go of the first is a move,
  // and only the last one's is a pointerup.
  const after = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointerId || (event.type !== 'pointercancel' && (event.buttons & 1) !== 0)) return
    const tapped = press.pointerType === 'touch' && event.type === 'pointerup' && tapAllowed(event) && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) <= clickSlop()
    press = null
    if (tapped && handEmpty()) closeStrip()
  }
  // Let go over another window it is never heard of here.
  const lost = () => void (press = null)
  const heard = ['pointermove', 'pointerup', 'pointercancel'] as const
  window.addEventListener('pointerdown', down, true)
  for (const type of heard) window.addEventListener(type, after, true)
  window.addEventListener('blur', lost)
  return () => {
    lost()
    window.removeEventListener('pointerdown', down, true)
    for (const type of heard) window.removeEventListener(type, after, true)
    window.removeEventListener('blur', lost)
  }
}
