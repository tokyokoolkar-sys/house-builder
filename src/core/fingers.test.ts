// The fingers on the window (SPEC v20 20c rules 1 and 2): counted from press to release, a second finger gives the
// first one's gesture up, and two quick taps make a double-tap. A mouse is never affected.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOUBLE_TAP_MS, doubleTap, fingerCancelled, forgetFingers, initPointerKind, tapAllowed, touchesDown, useLastPointer } from './pointer'

let target: EventTarget
let stop: () => void
let clock = 1000

/** A finger's pointer event; the first finger is the primary one. */
function finger(type: string, id: number, x: number, y: number, at = (clock += 50)) {
  const event = Object.assign(new Event(type), { pointerType: 'touch', pointerId: id, isPrimary: id === 1, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(event, 'timeStamp', { value: at })
  return event
}
const mouse = (type: string) => Object.assign(new Event(type), { pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: 0, clientY: 0, button: 0 })
const tap = (id: number, x: number, y: number) => {
  target.dispatchEvent(finger('pointerdown', id, x, y))
  target.dispatchEvent(finger('pointerup', id, x, y))
}

beforeEach(() => {
  target = new EventTarget()
  stop = initPointerKind(target)
})
afterEach(() => {
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
})

describe('counting fingers', () => {
  it('counts each finger from its press to its release or cancel', () => {
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    expect(touchesDown()).toBe(1)
    target.dispatchEvent(finger('pointerdown', 2, 80, 10))
    expect(touchesDown()).toBe(2)
    target.dispatchEvent(finger('pointercancel', 2, 80, 10))
    target.dispatchEvent(finger('pointerup', 1, 10, 10))
    expect(touchesDown()).toBe(0)
  })

  it('never counts a mouse', () => {
    target.dispatchEvent(mouse('pointerdown'))
    expect(touchesDown()).toBe(0)
  })
})

describe('a second finger cancels (rule 2)', () => {
  it('sends one pointercancel for the first finger when the second lands, and no tap counts until a new touch', () => {
    const cancels: Event[] = []
    target.addEventListener('pointercancel', (event) => cancels.push(event))
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    expect(tapAllowed()).toBe(true)
    target.dispatchEvent(finger('pointerdown', 2, 80, 10))
    // Once as the second lands, before anyone hears it; once more after, for whatever its own press started.
    expect(cancels.map((event) => (event as PointerEvent).pointerId)).toEqual([1, 2])
    expect(cancels.every(fingerCancelled)).toBe(true)
    // The fingers move apart and lift: neither release is a tap.
    target.dispatchEvent(finger('pointerup', 2, 90, 10))
    expect(tapAllowed()).toBe(false)
    target.dispatchEvent(finger('pointerup', 1, 0, 10))
    expect(tapAllowed()).toBe(false)
    expect(touchesDown()).toBe(0)
    // The next touch is a tap again.
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    expect(tapAllowed()).toBe(true)
  })

  it('does not count its own cancel as a finger lifting', () => {
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    target.dispatchEvent(finger('pointerdown', 2, 80, 10))
    expect(touchesDown()).toBe(2)
  })

  it('always allows a mouse click, even straight after a pinch', () => {
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    target.dispatchEvent(finger('pointerdown', 2, 80, 10))
    expect(tapAllowed(mouse('click'))).toBe(true)
    expect(tapAllowed({ nativeEvent: { pointerType: 'mouse' } })).toBe(true)
    expect(tapAllowed({ nativeEvent: { pointerType: 'touch' } })).toBe(false)
  })

  it('takes a lost finger for gone once a new primary finger presses', () => {
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    // Its release never came; the next touch starts afresh.
    target.dispatchEvent(finger('pointerdown', 1, 50, 50))
    expect(touchesDown()).toBe(1)
    expect(tapAllowed()).toBe(true)
  })
})

describe('double-tap (rule 1)', () => {
  it('is the second of two taps near each other in time and place', () => {
    tap(1, 10, 10)
    expect(doubleTap()).toBe(false)
    tap(1, 20, 15)
    expect(doubleTap()).toBe(true)
    // A third tap starts a new pair.
    tap(1, 20, 15)
    expect(doubleTap()).toBe(false)
  })

  it('needs the taps within 24 px', () => {
    tap(1, 10, 10)
    tap(1, 40, 10)
    expect(doubleTap()).toBe(false)
  })

  it('needs the taps within DOUBLE_TAP_MS', () => {
    target.dispatchEvent(finger('pointerdown', 1, 10, 10, 1000))
    target.dispatchEvent(finger('pointerup', 1, 10, 10, 1000))
    target.dispatchEvent(finger('pointerdown', 1, 10, 10, 1000 + DOUBLE_TAP_MS))
    target.dispatchEvent(finger('pointerup', 1, 10, 10, 1000 + DOUBLE_TAP_MS + 10))
    expect(doubleTap()).toBe(false)
  })

  it('does not count a drag as a tap', () => {
    tap(1, 10, 10)
    target.dispatchEvent(finger('pointerdown', 1, 10, 10))
    target.dispatchEvent(finger('pointerup', 1, 10, 30))
    expect(doubleTap()).toBe(false)
  })

  it('is never a mouse double-click', () => {
    tap(1, 10, 10)
    tap(1, 10, 10)
    expect(doubleTap({ nativeEvent: { pointerType: 'mouse' } })).toBe(false)
    expect(doubleTap({ nativeEvent: { pointerType: 'touch' } })).toBe(true)
  })
})
