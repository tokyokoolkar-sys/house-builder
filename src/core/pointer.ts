// The kind of pointer that pressed last: a finger, a pen or a mouse (SPEC v20 20c). Targets that must be wider
// for a finger, and the click slop, read it. With a mouse every number stays what it was before v20.
import { create } from 'zustand'

export type PointerKind = 'mouse' | 'pen' | 'touch'

export const useLastPointer = create<{ kind: PointerKind }>()(() => ({ kind: 'mouse' as PointerKind }))

/** a finger and a pen are told apart; anything else is a mouse */
function kindOf(pointerType: string): PointerKind {
  return pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse'
}

/** Notes the kind of a press. Only a change is stored, so the store does not wake its readers on every press. */
export function notePointer(event: { pointerType: string }): void {
  const kind = kindOf(event.pointerType)
  if (useLastPointer.getState().kind !== kind) useLastPointer.setState({ kind })
}

/**
 * Notes every press on the capturing phase of the window, so that by the time a press reaches any other
 * handler the kind is already known. Returns the remover.
 */
export function initPointerKind(target: EventTarget = window): () => void {
  const onDown = (event: Event) => notePointer(event as PointerEvent)
  target.addEventListener('pointerdown', onDown, { capture: true })
  return () => target.removeEventListener('pointerdown', onDown, { capture: true })
}

export const isTouch = (): boolean => useLastPointer.getState().kind === 'touch'

/** a press that travelled no further than this is a click, not a drag */
export const CLICK_SLOP_MOUSE_PX = 4
/** a finger wanders more than a mouse does, so a tap may move this far and still be a tap */
export const CLICK_SLOP_TOUCH_PX = 10
export const clickSlop = (): number => (isTouch() ? CLICK_SLOP_TOUCH_PX : CLICK_SLOP_MOUSE_PX)

/** handles, dots and rings are about twice as big to reach for a finger */
export const touchScale = (): number => (isTouch() ? 2 : 1)
export const useTouchScale = (): number => useLastPointer((s) => (s.kind === 'touch' ? 2 : 1))
