// A double-tap is two taps on the canvas (SPEC v20 20c rule 1): a tap on the HUD (Back, say) and then one on the
// canvas, however soon and near, are two single taps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fingerEvent } from './fingerTestKit'
import { doubleTap, forgetFingers, initPointerKind, setTapSurface, useLastPointer } from './pointer'

const canvas = new EventTarget()
const hud = new EventTarget()
let stop = () => {}

/** A finger's press and release at a pixel, on a target, as the window hears them first. */
function tap(on: EventTarget, x: number, y: number) {
  for (const type of ['pointerdown', 'pointerup']) {
    const event = fingerEvent(type, 1, x, y)
    Object.defineProperty(event, 'target', { value: on })
    window.dispatchEvent(event)
  }
}
const finger = { pointerType: 'touch' }

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  const stopKind = initPointerKind(window)
  const stopSurface = setTapSurface(canvas)
  stop = () => {
    stopSurface()
    stopKind()
  }
})
afterEach(() => {
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('the double-tap surface', () => {
  it('pairs two taps on the canvas', () => {
    tap(canvas, 50, 50)
    expect(doubleTap(finger)).toBe(false)
    tap(canvas, 52, 50)
    expect(doubleTap(finger)).toBe(true)
  })

  it('does not pair a HUD tap with a canvas tap within 500 ms and 24 px', () => {
    tap(hud, 50, 50)
    tap(canvas, 52, 50)
    expect(doubleTap(finger)).toBe(false)
  })

  it('does not pair a canvas tap with a HUD tap after it', () => {
    tap(canvas, 50, 50)
    tap(hud, 52, 50)
    expect(doubleTap(finger)).toBe(false)
    // And the HUD tap left nothing to pair the next canvas tap with.
    tap(canvas, 52, 50)
    expect(doubleTap(finger)).toBe(false)
  })
})
