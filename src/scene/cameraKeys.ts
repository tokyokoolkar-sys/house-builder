import type { HeldKeys } from './cameraMove'

const held: HeldKeys = { w: false, a: false, s: false, d: false, q: false, e: false, shift: false }

// Same test as isTypingTarget in core/keyboard.ts: keys typed into a field are not camera keys.
function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as Partial<HTMLElement> | null
  return element?.tagName === 'INPUT' || element?.tagName === 'TEXTAREA' || element?.isContentEditable === true
}

type Name = keyof HeldKeys

/** The held-key name for a key, or null when the key is not one the camera uses. */
function nameOf(key: string): Name | null {
  if (key === 'Shift') return 'shift'
  const letter = key.toLowerCase()
  return letter.length === 1 && 'wasdqe'.includes(letter) ? (letter as Name) : null
}

function release(): void {
  for (const name of Object.keys(held) as Name[]) held[name] = false
}

function onKeyDown(event: KeyboardEvent): void {
  // Ctrl, Meta and Alt combinations belong to the browser or the app's own shortcuts.
  if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return
  const name = nameOf(event.key)
  if (name) held[name] = true
}

// Releasing is always safe, so keyup is not filtered: a key held before focus moved into a field still lets go.
function onKeyUp(event: KeyboardEvent): void {
  const name = nameOf(event.key)
  if (name) held[name] = false
}

/**
 * Track which camera keys are held, until the returned stop function is called.
 * Nothing is prevented: none of these letters is used by the app's own shortcuts.
 */
export function startCameraKeys(target: EventTarget = window): () => void {
  release()
  const onBlur = () => release()
  target.addEventListener('keydown', onKeyDown as EventListener)
  target.addEventListener('keyup', onKeyUp as EventListener)
  // A blur means keyup may never arrive, so a key stuck down would keep the camera moving.
  target.addEventListener('blur', onBlur)
  return () => {
    target.removeEventListener('keydown', onKeyDown as EventListener)
    target.removeEventListener('keyup', onKeyUp as EventListener)
    target.removeEventListener('blur', onBlur)
    release()
  }
}

/** A copy of the keys held right now. */
export function heldKeys(): Readonly<HeldKeys> {
  return { ...held }
}
