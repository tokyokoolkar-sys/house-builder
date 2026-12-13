// A finger's tap outside a popover closes it (SPEC v21 rule 6). The popovers close on a document pointerdown
// (HiddenList, LevelPicker, which keep their press test in listDismiss); fingerGuards stops only clicks, and only on
// the canvas's wrapper. The popover's effect does not mount in this node test environment (no DOM), so the document
// is a stand-in and the press goes through the same outside test the popover uses.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onWindow, fingerEvent } from '../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../core/pointer'
import { useUI } from '../core/ui'
import { guardTouch } from '../scene/fingerGuards'
import { outsidePress } from './listDismiss'

let doc: EventTarget
let wrapper: EventTarget
let canvas: EventTarget
let outside: EventTarget
let heard: string[]
let closed: boolean
let stops: Array<() => void>

/** a click of a pointer kind, on a target */
function click(pointerType: string, on: EventTarget): Event {
  const made = new Event('click', { cancelable: true })
  Object.defineProperty(made, 'pointerType', { value: pointerType })
  Object.defineProperty(made, 'target', { value: on })
  return made
}

/** A finger's press on the stand-in document, as the popover's listener hears it, and on the window for the finger count. */
function press(id: number): void {
  const made = fingerEvent('pointerdown', id)
  window.dispatchEvent(made)
  doc.dispatchEvent(made)
}

beforeEach(() => {
  forgetFingers()
  doc = new EventTarget()
  const win = new EventTarget()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  stops = [initPointerKind(win)]
  wrapper = new EventTarget()
  canvas = new EventTarget()
  outside = new EventTarget()
  const inside = { contains: (node: unknown) => node === 'inside' }
  closed = false
  // The popover's own press test, as HiddenList and LevelPicker write it.
  doc.addEventListener('pointerdown', (event) => {
    if (outsidePress(inside, event.target)) closed = true
  })
  stops.push(guardTouch(wrapper, canvas))
  heard = []
  wrapper.addEventListener('click', (made) => void heard.push((made as Event & { pointerType: string }).pointerType))
  useUI.setState({ pickedNode: { kind: 'floor', id: 'f', index: 1 } })
})
afterEach(() => {
  stops.forEach((stop) => stop())
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('a finger tap outside a popover (SPEC v21 rule 6)', () => {
  it('closes the popover, and its click goes on to the app', () => {
    press(1)
    expect(closed).toBe(true)
    wrapper.dispatchEvent(click('touch', outside))
    expect(heard).toEqual(['touch'])
  })

  it('closes the popover on a pinch that starts outside it, and the pinch click is still stopped', () => {
    press(1)
    expect(closed).toBe(true)
    press(2)
    onWindow('pointerup', 2)
    onWindow('pointerup', 1)
    wrapper.dispatchEvent(click('touch', outside))
    expect(heard).toEqual([])
  })
})
