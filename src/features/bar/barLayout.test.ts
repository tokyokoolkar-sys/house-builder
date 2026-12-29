// v57 (SPEC v57 rule 15): what of the page the numbers in the scene keep clear of, as it stands on screen.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { inTheWay, layout, measured } from './barLayout'

class Box {
  offsetParent: Box | null = null
  set: Record<string, string> = {}
  style = { setProperty: (name: string, value: string) => void (this.set[name] = value) }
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
