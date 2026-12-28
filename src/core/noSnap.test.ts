// v56 (SPEC v56 rules 14 and 15): Alt as the page hears it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { heldKeys, startCameraKeys } from '../scene/cameraKeys'
import { handleKeyDown } from './keyboard'
import { fineHeld, snapsOff, watchAlt } from './noSnap'
import { shapeStep, wallStep } from './snap'
import { subscribeToolKey, subscribeTypedKey } from './toolKeys'
import { useUI } from './ui'

class Canvas extends EventTarget {}
class Move extends Event {
  constructor(type: string, init: PointerEventInit) {
    super(type, init)
    // The event's own fields are getters, which take no assignment.
    for (const [name, value] of Object.entries(init)) if (!(name in Event.prototype)) Reflect.set(this, name, value)
  }
}

let page: EventTarget
let canvas: Canvas
let stops: (() => void)[] = []

/** A key as the page hears it; says whether the browser was kept from it. */
function key(type: 'keydown' | 'keyup', name: string, altKey: boolean, { target = null, ...more }: Record<string, unknown> = {}): boolean {
  const event = Object.assign(new Event(type, { cancelable: true }), { key: name, altKey, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, ...more })
  Object.defineProperty(event, 'target', { value: target })
  page.dispatchEvent(event)
  return event.defaultPrevented
}
/** A pointer event over `target`, heard on the window first, as captured events are. */
function pointer(type: string, target: EventTarget, fields: Record<string, unknown> = {}): void {
  const event = Object.assign(new Event(type), { clientX: 40, clientY: 30, screenX: 0, screenY: 0, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, altKey: false, ...fields })
  Object.defineProperty(event, 'target', { value: target })
  page.dispatchEvent(event)
}
/** What a target is sent from here on. */
function heardBy(target: EventTarget) {
  const moves: { x: number; buttons: number; alt: boolean; free: boolean; shift: boolean }[] = []
  target.addEventListener('pointermove', (event) => {
    const { clientX, buttons, altKey, shiftKey } = event as PointerEvent
    moves.push({ x: clientX, buttons, alt: altKey, free: snapsOff(), shift: shiftKey })
  })
  return moves
}

beforeEach(() => {
  page = new EventTarget()
  vi.stubGlobal('window', page)
  vi.stubGlobal('HTMLCanvasElement', Canvas)
  vi.stubGlobal('PointerEvent', Move)
  canvas = new Canvas()
  useUI.setState({ viewing: null, tool: 'select', gridSizes: { wall: 1, shape: 0.5 } })
  stops = [watchAlt()]
})
afterEach(() => {
  for (const stop of stops) stop()
  vi.unstubAllGlobals()
})

describe('Alt held (SPEC v56 rules 11, 12)', () => {
  it('puts every grid to a centimetre, and is the fine step as Shift is', () => {
    expect([wallStep(), shapeStep(), fineHeld({ shiftKey: false }), fineHeld({ shiftKey: true })]).toEqual([1, 0.5, false, true])
    key('keydown', 'Alt', true)
    expect([snapsOff(), wallStep(), shapeStep(), fineHeld({ shiftKey: false }), fineHeld({ shiftKey: true })]).toEqual([true, 0.01, 0.01, true, true])
    key('keyup', 'Alt', false)
    expect([snapsOff(), wallStep(), shapeStep(), fineHeld({ shiftKey: false })]).toEqual([false, 1, 0.5, false])
  })
})

describe('Alt pressed and let go (SPEC v56 rule 14)', () => {
  it('tells at once with the mouse still, a drag its buttons too', () => {
    pointer('pointermove', canvas, { clientX: 55, buttons: 1 })
    const moves = heardBy(canvas)
    key('keydown', 'Alt', true, { shiftKey: true })
    key('keydown', 'Alt', true, { shiftKey: true, repeat: true })
    key('keyup', 'Alt', false)
    expect(moves).toEqual([
      { x: 55, buttons: 1, alt: true, free: true, shift: true },
      { x: 55, buttons: 1, alt: false, free: false, shift: false },
    ])
  })

  it('tells no button of the HUD it was moved over, but a drag that is over one', () => {
    const button = new EventTarget()
    const moves = heardBy(button)
    pointer('pointermove', button)
    key('keydown', 'Alt', true)
    expect(moves).toEqual([])
    pointer('pointermove', button, { buttons: 1, altKey: true })
    key('keyup', 'Alt', false)
    expect(moves).toHaveLength(1)
  })

  it.each([
    ['the mouse has left the page', 'pointerout', { buttons: 0 }],
    ['a finger was lifted', 'pointerup', { pointerType: 'touch' }],
    ['a pen was lifted', 'pointerup', { pointerType: 'pen' }],
    ['the browser took a finger away', 'pointercancel', { pointerType: 'touch' }],
  ])('tells nothing once %s, so that what follows the pointer does not come back', (_, type, fields) => {
    pointer('pointermove', canvas, { buttons: 1, ...fields })
    pointer(type, canvas, fields)
    const moves = heardBy(canvas)
    key('keydown', 'Alt', true)
    page.dispatchEvent(new Event('blur'))
    expect(moves).toEqual([])
    pointer('pointermove', canvas)
    key('keydown', 'Alt', true)
    expect(moves).toHaveLength(1)
  })

  it('tells a drag that has gone outside the page, and the mouse where its button came up', () => {
    pointer('pointermove', canvas, { buttons: 1 })
    pointer('pointerout', canvas, { buttons: 1 })
    const moves = heardBy(canvas)
    key('keydown', 'Alt', true)
    pointer('pointerup', canvas, { altKey: true })
    key('keyup', 'Alt', false)
    expect(moves.map(({ buttons }) => buttons)).toEqual([1, 0])
  })

  it('tells the still mouse where it is once a panel that opened over it has closed, and no panel', () => {
    // The browser tells such a mouse that it is over something else, and of no move.
    const panel = new EventTarget()
    pointer('pointermove', canvas)
    pointer('pointerout', canvas)
    pointer('pointerover', panel)
    const [under, over] = [heardBy(canvas), heardBy(panel)]
    key('keydown', 'Alt', true)
    key('keyup', 'Alt', false)
    expect([under.length, over.length]).toEqual([0, 0])
    pointer('pointerout', panel)
    pointer('pointerover', canvas)
    key('keydown', 'Alt', true)
    expect([under.length, over.length]).toEqual([1, 0])
  })

  it('tells nothing in view mode, where nothing is placed', () => {
    pointer('pointermove', canvas)
    const moves = heardBy(canvas)
    useUI.setState({ viewing: 'walk' as never })
    key('keydown', 'Alt', true)
    expect(moves).toEqual([])
  })
})

describe('Alt and the browser (SPEC v56 rule 15)', () => {
  it('never opens the menu: the key alone is kept, and so is a letter that would open one', () => {
    expect([key('keydown', 'Alt', true), key('keyup', 'Alt', false)]).toEqual([true, true])
    expect([key('keydown', 'd', true), key('keydown', 'f', true)]).toEqual([true, true])
    // In a field a letter with Alt may be one to type; AltGr is Ctrl and Alt.
    expect(key('keydown', 'f', true, { target: { tagName: 'INPUT' } })).toBe(false)
    expect(key('keydown', 'q', true, { ctrlKey: true })).toBe(false)
    expect(key('keydown', 'd', false)).toBe(false)
  })

  it('never leaves the page, by an arrow or Home, in a field or not', () => {
    for (const name of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home']) {
      expect(key('keydown', name, true), name).toBe(true)
      expect(key('keydown', name, true, { target: { tagName: 'INPUT' } }), name).toBe(true)
      expect(key('keydown', name, false), name).toBe(false)
    }
  })

  it('is not stuck after the window was left with it held, and is there again when the pointer brings it back', () => {
    key('keydown', 'Alt', true)
    page.dispatchEvent(new Event('blur'))
    expect(snapsOff()).toBe(false)
    pointer('pointermove', canvas, { altKey: true })
    expect(snapsOff()).toBe(true)
    pointer('pointermove', canvas)
    expect(snapsOff()).toBe(false)
  })

  it('leaves the keys of the camera to the camera', () => {
    stops.push(startCameraKeys())
    key('keydown', 'w', true)
    key('keydown', 'e', true)
    expect(heldKeys()).toMatchObject({ w: true, e: true, a: false })
    key('keyup', 'w', true)
    expect(heldKeys().w).toBe(false)
  })
})

describe('the keys of a drawing with Alt held (SPEC v56 rule 11)', () => {
  const press = (name: string, more = {}) =>
    handleKeyDown({ key: name, ctrlKey: false, metaKey: false, shiftKey: false, altKey: true, repeat: false, target: null, preventDefault: () => {}, ...more })

  it('are heard: a typed size, Enter, Backspace, Escape and R', () => {
    const heard: string[] = []
    useUI.setState({ tool: 'wall' })
    stops.push(subscribeTypedKey((char) => (heard.push(char), true)))
    for (const name of ['Enter', 'Backspace', 'Escape', 'R'] as const) stops.push(subscribeToolKey(name, () => (heard.push(name), true)))
    for (const name of ['4', '.', '2', 'Enter', 'Backspace', 'Escape', 'r']) press(name)
    expect(heard).toEqual(['4', '.', '2', 'Enter', 'Backspace', 'Escape', 'R'])
  })

  it('leave Enter to a button that has the focus, as without Alt', () => {
    const heard: string[] = []
    useUI.setState({ tool: 'wall' })
    stops.push(subscribeToolKey('Enter', () => (heard.push('Enter'), true)))
    press('Enter', { target: { tagName: 'BUTTON' } })
    expect(heard).toEqual([])
  })

  it('do nothing else: no digit picks a tool, Backspace deletes nothing, no letter is a shortcut', () => {
    const { gridShown } = useUI.getState()
    for (const name of ['4', 'Backspace', 'g', 'v', 'Delete']) press(name)
    press('z', { ctrlKey: true })
    expect(useUI.getState()).toMatchObject({ tool: 'select', gridShown, viewing: null })
  })
})
