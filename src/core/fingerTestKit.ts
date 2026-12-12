// Test helper: a finger's pointer events on the window, as the browser sends them before the canvas hears them, for
// the finger tracking in core/pointer (SPEC v20 20c). Tests stub the window with an EventTarget and call
// initPointerKind(window) first.

/** A finger's pointer event; finger 1 is the primary one. */
export function fingerEvent(type: string, id: number, x = 0, y = 0): Event {
  return Object.assign(new Event(type), {
    pointerType: 'touch',
    pointerId: id,
    isPrimary: id === 1,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
  })
}

/** Sends a finger's event to the window. */
export const onWindow = (type: string, id: number, x = 0, y = 0): void => void window.dispatchEvent(fingerEvent(type, id, x, y))
