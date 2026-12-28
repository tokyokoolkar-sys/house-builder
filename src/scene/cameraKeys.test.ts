import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { heldKeys, startCameraKeys } from './cameraKeys'

// Node has no DOM, so the events are plain Events with a key, dispatched on a plain EventTarget.
// `from` is the element the key came from: the listener sees it as event.target, as a browser would.
function press(
  target: EventTarget,
  type: 'keydown' | 'keyup',
  key: string,
  mods: Partial<KeyboardEventInit> = {},
  from: EventTarget = target,
) {
  const event = Object.assign(new Event(type), { key, ctrlKey: false, metaKey: false, altKey: false, ...mods })
  Object.defineProperty(event, 'target', { value: from })
  target.dispatchEvent(event)
}

/** A stand-in for an input element: it reports the tag name keyboard.ts checks. */
function fieldOf(tagName: string): EventTarget {
  return Object.assign(new EventTarget(), { tagName })
}

let target: EventTarget
let stop: () => void

beforeEach(() => {
  target = new EventTarget()
  stop = startCameraKeys(target)
})
afterEach(() => stop())

describe('startCameraKeys', () => {
  it('marks a camera key held while it is down, and clears it on keyup', () => {
    press(target, 'keydown', 'e')
    expect(heldKeys().e).toBe(true)
    press(target, 'keyup', 'e')
    expect(heldKeys().e).toBe(false)
  })

  it('reads letters without regard to case, so Shift+W is w', () => {
    press(target, 'keydown', 'W', { shiftKey: true })
    expect(heldKeys().w).toBe(true)
    expect(heldKeys().shift).toBe(false)
  })

  it('tracks Shift on its own', () => {
    press(target, 'keydown', 'Shift', { shiftKey: true })
    expect(heldKeys().shift).toBe(true)
    press(target, 'keyup', 'Shift')
    expect(heldKeys().shift).toBe(false)
  })

  it('ignores keys that are not camera keys', () => {
    press(target, 'keydown', 'x')
    press(target, 'keydown', 't')
    expect(heldKeys()).toEqual({ w: false, a: false, s: false, d: false, q: false, e: false, shift: false })
  })

  it('ignores keys typed into a text field', () => {
    press(target, 'keydown', 'w', {}, fieldOf('INPUT'))
    press(target, 'keydown', 'e', {}, fieldOf('TEXTAREA'))
    expect(heldKeys().w).toBe(false)
    expect(heldKeys().e).toBe(false)
  })

  it('ignores keys in a contentEditable element', () => {
    press(target, 'keydown', 'd', {}, Object.assign(new EventTarget(), { isContentEditable: true }))
    expect(heldKeys().d).toBe(false)
  })

  it('ignores Ctrl and Meta combinations, and moves on with Alt held (SPEC v56 rule 15)', () => {
    press(target, 'keydown', 'w', { ctrlKey: true })
    press(target, 'keydown', 'a', { metaKey: true })
    press(target, 'keydown', 's', { altKey: true })
    expect(heldKeys().w).toBe(false)
    expect(heldKeys().a).toBe(false)
    expect(heldKeys().s).toBe(true)
  })

  it('releases every key when the window loses focus', () => {
    press(target, 'keydown', 'w')
    press(target, 'keydown', 'shift', { shiftKey: true })
    target.dispatchEvent(new Event('blur'))
    expect(heldKeys().w).toBe(false)
    expect(heldKeys().shift).toBe(false)
  })

  it('still releases a held key on keyup from a text field', () => {
    press(target, 'keydown', 'q')
    press(target, 'keyup', 'q', {}, fieldOf('INPUT'))
    expect(heldKeys().q).toBe(false)
  })

  it('stops listening once the stop function is called, and releases the keys', () => {
    press(target, 'keydown', 'e')
    stop()
    expect(heldKeys().e).toBe(false)
    press(target, 'keydown', 'e')
    expect(heldKeys().e).toBe(false)
  })
})
