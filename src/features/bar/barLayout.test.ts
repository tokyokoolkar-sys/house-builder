// v57 (SPEC v57 rule 15): what of the page the numbers in the scene keep clear of, as it stands on screen.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { inTheWay, layout, measured, messagesChanged } from './barLayout'

class Box {
  offsetParent: Box | null = null
  set: Record<string, string> = {}
  style: Record<string, unknown> = { setProperty: (name: string, value: string) => void (this.set[name] = value), removeProperty: (name: string) => void delete this.set[name] }
  toggleAttribute = (name: string, on: boolean) => void (on ? (this.set[name] = '') : delete this.set[name])
  constructor(
    readonly offsetLeft: number,
    readonly offsetTop: number,
    readonly offsetWidth: number,
    readonly offsetHeight: number,
    /** by how much a `translate` moves it, which its offsets do not tell */
    readonly shift = 0,
  ) {}
  getBoundingClientRect = () => ({ left: this.offsetLeft + this.shift })
}
const forget: (() => void)[] = []
const add = (part: Parameters<typeof measured>[0], box: Box) => void forget.push(measured(part)(box as never)!)

beforeEach(() => {
  vi.stubGlobal('HTMLElement', Box)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} })
})
afterEach(() => {
  forget.splice(0).reverse().forEach((undo) => undo())
  vi.unstubAllGlobals()
})

it('the strip and the row of tools count where they are, in the middle, not where their left edge is before the shift', () => {
  add('hud', new Box(0, 0, 1280, 800))
  add('tools', new Box(640, 728, 981, 56, -490.5))
  add('strip', new Box(640, 500, 1248, 216, -624))
  expect(inTheWay()).toEqual([
    { left: 149.5, top: 728, right: 1130.5, bottom: 784 },
    { left: 16, top: 500, right: 1264, bottom: 716 },
  ])
})

it('the messages stand over the strip, and over the row of tools where there is none (piece 9)', () => {
  const hud = new Box(0, 0, 1280, 800)
  add('hud', hud)
  add('tools', new Box(640, 728, 981, 56, -490.5))
  // 12 px over what is there: the strip's top is at 500 of 800.
  expect(hud.set['--above-bar']).toBe('84px')
  add('strip', new Box(640, 500, 1248, 216, -624))
  expect(hud.set['--above-bar']).toBe('312px')
})

it('a challenge’s brief is in the way of the numbers, and the bar is told where its corner ends', () => {
  add('hud', new Box(0, 0, 1280, 800))
  expect(layout.corner).toBeNull()
  add('brief', new Box(904, 88, 360, 252))
  expect([layout.corner, inTheWay()]).toEqual([{ left: 904, bottom: 340 }, [{ left: 904, top: 88, right: 1264, bottom: 340 }]])
})

/** The messages: they go on in more lines where they may not be as wide as they would like. */
class Messages extends Box {
  childElementCount = 1
  constructor(readonly wide: number) {
    super(0, 0, 0, 0)
    const at = { most: wide }
    Object.defineProperty(this.style, 'maxWidth', { set: (value: string) => void (at.most = value === '' ? wide : parseFloat(value)) })
    Object.defineProperty(this, 'offsetWidth', { get: () => Math.min(wide, at.most) })
    Object.defineProperty(this, 'offsetHeight', { get: () => 20 + 22 * Math.ceil(wide / Math.min(wide, at.most)) })
  }
}
/** The page at 1280 x 800 with the storeys, the bar on top and the row of names. */
const page = () => {
  const hud = new Box(0, 0, 1280, 800)
  add('hud', hud)
  add('top', new Box(290, 16, 974, 56))
  add('levels', new Box(16, 16, 120, 240))
  add('tools', new Box(640, 728, 981, 56, -490.5))
  return hud
}
const DISPLAY = () => new Box(290, 82, 880, 618)
const clear = (a: { left: number; top: number; right: number; bottom: number }, b: typeof a) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

it('a message stands in the middle over the row of names, and beside a panel that is there', () => {
  page()
  const messages = new Messages(220)
  add('messages', messages)
  expect(layout.message).toEqual({ left: 530, top: 674, right: 750, bottom: 716 })
  add('menu', DISPLAY())
  // Left of Display, under the storeys.
  expect(layout.message!.right).toBeLessThanOrEqual(290 - 12)
  expect(inTheWay().every((panel) => clear(layout.message!, panel))).toBe(true)
  expect(messages.style.left).toBe(`${layout.message!.left}px`)
})

it('a long message goes on in more lines before it lies on anything', () => {
  page()
  add('messages', new Messages(560))
  add('menu', DISPLAY())
  expect(layout.message!.right - layout.message!.left).toBeLessThanOrEqual(262)
  expect(inTheWay().every((panel) => clear(layout.message!, panel))).toBe(true)
})

it('with no free place at all the top bar’s panel ends higher, until the message is gone', () => {
  const hud = page()
  add('more', new Box(16, 268, 300, 448))
  const menu = DISPLAY()
  // The page keeps it over the end it is given.
  Object.defineProperty(menu, 'offsetHeight', { get: () => (hud.set['--menu-end'] ? parseFloat(hud.set['--menu-end']) - 82 : 618) })
  add('menu', menu)
  const messages = new Messages(560)
  add('messages', messages)
  expect(hud.set['--menu-end']).toBe('662px')
  expect(layout.message).toEqual({ left: 360, top: 674, right: 920, bottom: 716 })
  messages.childElementCount = 0
  messagesChanged()
  expect([layout.message, hud.set['--menu-end']]).toEqual([null, undefined])
})

it('the strip is out of sight behind an open panel of the top bar, and nothing keeps clear of it then', () => {
  const hud = page()
  add('strip', new Box(640, 500, 1248, 216, -624))
  expect(hud.set['data-strip-under']).toBeUndefined()
  add('menu', DISPLAY())
  expect(hud.set['data-strip-under']).toBe('')
  expect(inTheWay()).not.toContainEqual({ left: 16, top: 500, right: 1264, bottom: 716 })
  forget.pop()!()
  expect(hud.set['data-strip-under']).toBeUndefined()
})

it('More ends under the storeys, however many there are', () => {
  const hud = new Box(0, 0, 1280, 800)
  add('hud', hud)
  add('levels', Object.assign(new Box(16, 16, 460, 500), { firstElementChild: new Box(0, 0, 110, 240) }))
  expect(hud.set['--under-levels']).toBe('268px')
})
