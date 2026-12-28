// Enter to the bar and the strip (SPEC v55 rule 52), and presses on the scene as Esc and the strip hear of them (rules 40 and 51).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../core/ui'
import { closeStrip, toggleChange, useBar } from './barStore'
import { enterable } from './enterBar'
import { scenePressed, watchScene } from './scenePress'
import { barHouse, open } from './testBar'

beforeEach(() => open(barHouse(), { kind: 'stair', id: 's' }))
afterEach(() => vi.unstubAllGlobals())

describe('where Enter goes', () => {
  // As a page does: the first of its elements that one of the selectors is for.
  const page = (...elements: string[]) => vi.stubGlobal('document', { querySelector: (list: string) => elements.find((one) => list.split(', ').includes(one)) ?? null })
  const [BUTTON, FRAMED, PICTURE] = ['.bar[data-spot] button:not(:disabled)', '.strip [aria-current="true"]', '.strip .picture']

  it('is the framed picture with a tool in the hand, though others stand before it', () => {
    useUI.getState().setTool('stair')
    page(PICTURE, FRAMED, BUTTON)
    expect(enterable()).toBe(FRAMED)
    page(PICTURE)
    expect(enterable()).toBe(PICTURE)
  })

  it('is the bar with the hand empty, or the strip where there is none', () => {
    page(PICTURE, FRAMED, BUTTON)
    expect(enterable()).toBe(BUTTON)
    page(PICTURE, FRAMED)
    expect(enterable()).toBe(FRAMED)
    page()
    expect(enterable()).toBeNull()
  })
})

describe('the scene is pressed', () => {
  class Canvas {}
  let stop = () => {}
  const send = (type: string, fields: object = {}) =>
    window.dispatchEvent(Object.defineProperties(new Event(type), Object.fromEntries(Object.entries({ target: new Canvas(), pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 0, clientY: 0, ...fields }).map(([key, value]) => [key, { value }]))))
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('HTMLCanvasElement', Canvas)
    stop = watchScene()
  })
  afterEach(() => stop())

  it('from the press to the release', () => {
    send('pointerdown', { buttons: 1 })
    send('pointermove', { button: -1, buttons: 1 })
    expect(scenePressed()).toBe(true)
    send('pointerup')
    expect(scenePressed()).toBe(false)
  })

  it('until the left button is let go, whichever goes last of two', () => {
    send('pointerdown', { buttons: 1 })
    send('pointermove', { button: 2, buttons: 3 })
    expect(scenePressed()).toBe(true)
    // The left one goes first, which a browser tells as a move, and the release is the right one's.
    send('pointermove', { button: 0, buttons: 2 })
    expect(scenePressed()).toBe(false)
    send('pointerup', { button: 2 })
    expect(scenePressed()).toBe(false)
  })

  it('no longer when the window loses the focus, nor by the right button or on the page', () => {
    send('pointerdown', { buttons: 1 })
    window.dispatchEvent(new Event('blur'))
    expect(scenePressed()).toBe(false)
    send('pointerdown', { button: 2, buttons: 2 })
    send('pointerdown', { target: {}, buttons: 1 })
    expect(scenePressed()).toBe(false)
  })

  it('closes the strip at once by the mouse, and by a finger only when it was a tap', () => {
    toggleChange('stair')
    send('pointerdown', { target: {}, buttons: 1 })
    expect(useBar.getState().strip).not.toBeNull()
    send('pointerdown', { buttons: 1 })
    expect(useBar.getState().strip).toBeNull()
    send('pointerup')
    toggleChange('stair')
    send('pointerdown', { pointerType: 'touch', buttons: 1 })
    send('pointermove', { pointerType: 'touch', buttons: 1, clientX: 90 })
    send('pointerup', { pointerType: 'touch', clientX: 90 })
    expect(useBar.getState().strip).not.toBeNull()
    send('pointerdown', { pointerType: 'touch', buttons: 1 })
    send('pointerup', { pointerType: 'touch' })
    expect(useBar.getState().strip).toBeNull()
    closeStrip()
  })
})
