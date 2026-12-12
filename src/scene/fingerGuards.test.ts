// A long press does nothing over the canvas, and a finger's tap elsewhere lets go of the picked node (SPEC v20 20c
// rule 5). A mouse's right click and clicks go on as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onWindow } from '../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../core/pointer'
import { useUI } from '../core/ui'
import { guardTouch } from './fingerGuards'

let wrapper: EventTarget
let canvas: EventTarget
let stop: () => void

/** An event of this pointer kind on a target inside the wrapper. */
function event(type: string, pointerType: string, on: EventTarget) {
  const made = new Event(type, { cancelable: true })
  Object.defineProperty(made, 'pointerType', { value: pointerType })
  Object.defineProperty(made, 'target', { value: on })
  return made
}

beforeEach(() => {
  wrapper = new EventTarget()
  canvas = new EventTarget()
  stop = guardTouch(wrapper, canvas)
  useUI.setState({ pickedNode: { kind: 'floor', id: 'f', index: 1 } })
})
afterEach(() => {
  stop()
  useLastPointer.setState({ kind: 'mouse' })
  useUI.setState({ pickedNode: null })
})

describe('the long press', () => {
  it("opens no browser menu for a finger, and leaves a mouse's right click alone", () => {
    const long = event('contextmenu', 'touch', canvas)
    wrapper.dispatchEvent(long)
    expect(long.defaultPrevented).toBe(true)
    const right = event('contextmenu', 'mouse', canvas)
    wrapper.dispatchEvent(right)
    expect(right.defaultPrevented).toBe(false)
  })

  it('reads the last press when the menu event carries no pointer type', () => {
    useLastPointer.setState({ kind: 'touch' })
    const long = event('contextmenu', '', canvas)
    wrapper.dispatchEvent(long)
    expect(long.defaultPrevented).toBe(true)
  })
})

describe("a pinch's click", () => {
  it('is stopped before anyone else on the wrapper hears it, and a plain tap or a mouse click is not', () => {
    vi.stubGlobal('window', new EventTarget())
    const stopKind = initPointerKind(window)
    const heard: string[] = []
    wrapper.addEventListener('click', (made) => void heard.push((made as Event & { pointerType: string }).pointerType))
    onWindow('pointerdown', 1)
    onWindow('pointerup', 1)
    wrapper.dispatchEvent(event('click', 'touch', canvas))
    wrapper.dispatchEvent(event('click', 'mouse', canvas))
    expect(heard).toEqual(['touch', 'mouse'])
    onWindow('pointerdown', 1)
    onWindow('pointerdown', 2)
    onWindow('pointerup', 2)
    onWindow('pointerup', 1)
    useUI.setState({ pickedNode: { kind: 'floor', id: 'f', index: 1 } })
    wrapper.dispatchEvent(event('click', 'touch', canvas))
    expect(heard).toEqual(['touch', 'mouse'])
    // A pinch is not a tap elsewhere either: the pick stays.
    expect(useUI.getState().pickedNode).not.toBeNull()
    wrapper.dispatchEvent(event('click', 'mouse', canvas))
    expect(heard).toEqual(['touch', 'mouse', 'mouse'])
    stopKind()
    forgetFingers()
    vi.unstubAllGlobals()
  })
})

describe('a tap elsewhere', () => {
  it("clears the picked node for a finger's tap on the canvas", () => {
    wrapper.dispatchEvent(event('click', 'touch', canvas))
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it('keeps it for a mouse click, and for a tap on a label over the canvas', () => {
    wrapper.dispatchEvent(event('click', 'mouse', canvas))
    wrapper.dispatchEvent(event('click', 'touch', new EventTarget()))
    expect(useUI.getState().pickedNode).toEqual({ kind: 'floor', id: 'f', index: 1 })
  })
})
