import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLICK_SLOP_MOUSE_PX,
  CLICK_SLOP_TOUCH_PX,
  clickSlop,
  initPointerKind,
  isTouch,
  notePointer,
  touchScale,
  useLastPointer,
} from './pointer'

afterEach(() => useLastPointer.setState({ kind: 'mouse' }))

describe('notePointer', () => {
  it('reads a finger as touch, a pen as pen, and anything else as a mouse', () => {
    notePointer({ pointerType: 'touch' })
    expect(useLastPointer.getState().kind).toBe('touch')
    notePointer({ pointerType: 'pen' })
    expect(useLastPointer.getState().kind).toBe('pen')
    notePointer({ pointerType: 'mouse' })
    expect(useLastPointer.getState().kind).toBe('mouse')
    notePointer({ pointerType: '' })
    expect(useLastPointer.getState().kind).toBe('mouse')
  })

  it('stores only a change', () => {
    const listener = vi.fn()
    const stop = useLastPointer.subscribe(listener)
    notePointer({ pointerType: 'mouse' })
    expect(listener).not.toHaveBeenCalled()
    notePointer({ pointerType: 'touch' })
    expect(listener).toHaveBeenCalledTimes(1)
    notePointer({ pointerType: 'touch' })
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('initPointerKind', () => {
  it('notes a finger press on its target, and stops once removed', () => {
    const target = new EventTarget()
    const stop = initPointerKind(target)
    const press = new Event('pointerdown') as Event & { pointerType: string }
    press.pointerType = 'touch'
    target.dispatchEvent(press)
    expect(isTouch()).toBe(true)

    stop()
    useLastPointer.setState({ kind: 'mouse' })
    target.dispatchEvent(press)
    expect(isTouch()).toBe(false)
  })
})

describe('clickSlop and touchScale', () => {
  it('is 4 px and 1 for a mouse, 10 px and 2 for a finger', () => {
    expect(clickSlop()).toBe(CLICK_SLOP_MOUSE_PX)
    expect(CLICK_SLOP_MOUSE_PX).toBe(4)
    expect(touchScale()).toBe(1)

    useLastPointer.setState({ kind: 'touch' })
    expect(clickSlop()).toBe(CLICK_SLOP_TOUCH_PX)
    expect(CLICK_SLOP_TOUCH_PX).toBe(10)
    expect(touchScale()).toBe(2)
  })
})
