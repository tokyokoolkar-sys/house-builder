// v56 (SPEC v56 rules 11 to 15): while Alt is held nothing snaps, and what moves by steps takes the fine one. This is the one place
// that says so. Tools and drags ask it as they work, so that what the pointer does with Alt held is the same in all of them.
import { isTypingTarget } from './typing'
import type { Vec2 } from './types'
import { useUI } from './ui'

/** With nothing to catch on, a point goes by this, metres. */
export const FREE_STEP = 0.01

let held = false
/** The pointer's last event, for telling a tool or a drag of a change while the mouse is still. */
let last: PointerEvent | null = null

/** Alt is held: no catch on any part, no grid, no 45° line. */
export const snapsOff = (): boolean => held

/** The fine step: Shift, or Alt (SPEC v56 rule 12). */
export const fineHeld = (event: { shiftKey: boolean }): boolean => event.shiftKey || held

const hundredths = (metres: number) => Math.round(metres * 100) / 100 + 0
export const toCentimetre = ({ x, z }: Vec2): Vec2 => ({ x: hundredths(x), z: hundredths(z) })

/**
 * The pointer's last move over again, with the keys as they are now: whatever is placed or dragged is worked out from the pointer's
 * moves, and Alt has to tell at once, also with the mouse still (SPEC v56 rule 14). Over the HUD nothing is, unless a button is held.
 */
function moveAgain({ ctrlKey = false, shiftKey = false, metaKey = false }: Partial<KeyboardEvent>): void {
  if (!last?.target || useUI.getState().viewing || (!last.buttons && !(last.target instanceof HTMLCanvasElement))) return
  const { clientX, clientY, screenX, screenY, buttons, pointerId, pointerType, isPrimary, target } = last
  target.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, cancelable: true, composed: true, button: -1, clientX, clientY, screenX, screenY, buttons, pointerId, pointerType, isPrimary, ctrlKey, shiftKey, metaKey, altKey: held }),
  )
}

/** Alt as a key or the window has it now; the pointer's own events bring it along and need no second move. */
export function holdAlt(now: boolean, keys: Partial<KeyboardEvent> = {}): void {
  if (now === held) return
  held = now
  moveAgain(keys)
}

function onKey(event: KeyboardEvent): void {
  holdAlt(event.altKey, event)
  const { key } = event
  // A lone Alt would hand the keyboard to the browser's menu.
  if (key === 'Alt') return event.preventDefault()
  if (!event.altKey || event.ctrlKey || event.metaKey) return
  // Alt + Left is the browser's Back, Alt + Home its start page, and Alt + a letter opens one of its menus or its address bar.
  if (key.startsWith('Arrow') || key === 'Home' || (key.length === 1 && !isTypingTarget(event.target))) event.preventDefault()
}

function onPointer(event: PointerEvent): void {
  held = event.altKey
  last = event.type === 'pointerup' && event.pointerType !== 'mouse' ? null : event
}

/**
 * What the pointer is over now. A still mouse is told no more than that when a panel closes under it; onGone has just let go of the
 * panel. Alt itself is left to the keys and the pointer's moves.
 */
function onOver(event: PointerEvent): void {
  last = event
}

/** Alt + Tab takes the key's release to another window. */
const onBlur = () => holdAlt(false)

/**
 * The pointer is no longer over the page: a mouse that left what it was over with no button held, a finger or a pen that was lifted, a
 * pointer the browser took away. Told a move from there, whatever follows the pointer would come back.
 */
function onGone(event: PointerEvent): void {
  if (event.type === 'pointercancel' || !event.buttons) last = null
}

const POINTER = ['pointerdown', 'pointermove', 'pointerup'] as const
const GONE = ['pointerout', 'pointercancel'] as const
const KEYS = ['keydown', 'keyup'] as const

/** Listens for Alt until the returned function is called; before everything else, which asks while it hears the same event. */
export function watchAlt(): () => void {
  for (const type of KEYS) window.addEventListener(type, onKey, true)
  for (const type of POINTER) window.addEventListener(type, onPointer, true)
  window.addEventListener('pointerover', onOver, true)
  for (const type of GONE) window.addEventListener(type, onGone, true)
  window.addEventListener('blur', onBlur)
  return () => {
    for (const type of KEYS) window.removeEventListener(type, onKey, true)
    for (const type of POINTER) window.removeEventListener(type, onPointer, true)
    window.removeEventListener('pointerover', onOver, true)
    for (const type of GONE) window.removeEventListener(type, onGone, true)
    window.removeEventListener('blur', onBlur)
    held = false
    last = null
  }
}
