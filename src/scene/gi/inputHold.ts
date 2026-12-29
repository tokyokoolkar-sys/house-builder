// v29 DDGI: whether a pointer is pressed or a key is repeating (see DDGISystem.checkScene: an edit then may be a drag,
// so the probes wait for the scene to settle before rebuilding, SETTLE_MS rather than QUICK_MS).

/** v55: a pressed pointer that moved this short a time ago (ms) is moving still: a mouse tells of itself every few ms */
const MOVING_MS = 100

/** The window and document the hold listens on (the page's own, or a test's stand-ins). */
export interface HoldTargets {
  window: EventTarget
  document: EventTarget & { visibilityState?: string }
}

/**
 * Listens on the window, in the capture phase, so the tools' own handlers cannot hide it. Each pointer is followed by
 * its id, and let go on its pointerup, pointercancel or lostpointercapture (a drag whose element lost the capture, or
 * one the browser took over), so a second release of the same pointer does no harm. Everything is let go when the
 * window loses focus or the page is hidden: a pointer released outside the window, or a tab switched mid-drag, sends
 * no pointerup, and a key held then sends no keyup. A hold that stayed would only cost each later edit the slow
 * settle, but it would cost it for good.
 */
export function trackInput(targets: HoldTargets = { window, document }): { held: () => boolean; moving: () => boolean; stop: () => void } {
  const { window: page, document: doc } = targets
  const pointers = new Set<number>()
  let repeating = false
  let movedAt = -Infinity
  const down = (event: Event) => {
    pointers.add((event as PointerEvent).pointerId)
  }
  const up = (event: Event) => {
    pointers.delete((event as PointerEvent).pointerId)
  }
  const move = () => {
    if (pointers.size > 0) movedAt = performance.now()
  }
  const key = (event: Event) => {
    repeating = (event as KeyboardEvent).repeat
  }
  const keyUp = () => {
    repeating = false
  }
  const clear = () => {
    pointers.clear()
    repeating = false
  }
  const visibility = () => {
    if (doc.visibilityState === 'hidden') clear()
  }
  const options = { capture: true }
  const listeners: [EventTarget, string, (event: Event) => void, AddEventListenerOptions | undefined][] = [
    [page, 'pointerdown', down, options],
    [page, 'pointermove', move, options],
    [page, 'pointerup', up, options],
    [page, 'pointercancel', up, options],
    [page, 'lostpointercapture', up, options],
    [page, 'keydown', key, options],
    [page, 'keyup', keyUp, options],
    [page, 'blur', clear, undefined],
    [doc, 'visibilitychange', visibility, undefined],
  ]
  for (const [target, type, listener, how] of listeners) target.addEventListener(type, listener, how)
  return {
    held: () => pointers.size > 0 || repeating,
    moving: () => performance.now() - movedAt < MOVING_MS,
    stop: () => {
      for (const [target, type, listener, how] of listeners) target.removeEventListener(type, listener, how)
    },
  }
}
