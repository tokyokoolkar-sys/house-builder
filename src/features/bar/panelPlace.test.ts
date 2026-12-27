// v55 (SPEC v55 rule 44): where the bar's lists and pickers open.
import { describe, expect, it } from 'vitest'
import type { ScreenRect } from './barPlace'
import { besidePlace, covered, FAIR_ROOM, GAP, panelPlace, type PanelPlace, type PanelPlaceInput, type ScreenPoint } from './panelPlace'

const box = (left: number, top: number, right: number, bottom: number): ScreenRect => ({ left, top, right, bottom })
const corners = ({ left, top, right, bottom }: ScreenRect) => [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]
const PICKER = { width: 336, height: 415 }
const LIST = { width: 200, height: 216 }
/** 1600 x 900: the storeys end at 72, the top bar at 72, the row of tools begins at 808 */
const free = box(72, 72, 1600, 808)

/** The bar 744 wide with its left end and top there, a button 40 wide so far along it. */
function ask(at: { left: number; top: number; height?: number; width?: number }, along: number, thing: ScreenRect | null, more: Partial<PanelPlaceInput> = {}) {
  const { left, top, height = 52, width = 744 } = at
  const input: PanelPlaceInput = { bar: box(left, top, left + width, top + height), button: box(left + along, top + 6, left + along + 40, top + 46), panel: PICKER, free, thing: thing ? corners(thing) : [], ...more }
  const place = panelPlace(input)
  return { input, place, rect: rectOf(place, input) }
}
const rectOf = (place: PanelPlace, { panel }: PanelPlaceInput) => box(place.left, place.top, place.left + panel.width, place.bottom)
const covers = (rect: ScreenRect, thing: ScreenRect) => covered(corners(thing), rect)

describe('how much of a thing a rectangle covers', () => {
  it('is what of the outline round its points lies in it', () => {
    const thing = corners(box(0, 0, 100, 100))
    expect(covered(thing, box(50, 50, 200, 200))).toBeCloseTo(2500)
    expect(covered(thing, box(-10, -10, 200, 200))).toBeCloseTo(10000)
    expect(covered(thing, box(100, 0, 200, 100))).toBeCloseTo(0)
    expect(covered([...thing, { x: 40, y: 60 }], box(0, 0, 100, 50))).toBeCloseTo(5000)
    expect(covered([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }], box(50, 50, 100, 100))).toBeCloseTo(0)
  })

  it('is nothing for nothing, a point or a line', () => {
    for (const points of [[], [{ x: 5, y: 5 }], [{ x: 0, y: 0 }, { x: 9, y: 9 }]]) expect(covered(points, box(0, 0, 10, 10))).toBe(0)
  })
})

describe('the side the texture panel takes', () => {
  const beside = (left: number, thing: readonly ScreenPoint[] = []) => besidePlace({ picker: { left, right: left + 336 }, from: 60, to: 1600, panel: { width: 440, top: 284, bottom: 884 }, thing })

  it('is the one with more room where only one has all it wants', () => {
    expect(beside(300)).toEqual({ left: 300 + 336 + 12, width: 440 })
    expect(beside(1000)).toEqual({ left: 1000 - 12 - 440, width: 440 })
    expect(beside(400, corners(box(700, 300, 1300, 800)))).toEqual({ left: 748, width: 440 })
  })

  it('with that much on both, the one that covers less of the thing, and the right one when neither does more', () => {
    expect(beside(784)).toEqual({ left: 1132, width: 440 })
    expect(beside(784, corners(box(1150, 300, 1590, 700)))).toEqual({ left: 784 - 12 - 440, width: 440 })
    expect(beside(784, corners(box(100, 300, 700, 700)))).toEqual({ left: 1132, width: 440 })
  })

  it('is as wide as there is room for', () => {
    const { left, width } = besidePlace({ picker: { left: 300, right: 636 }, from: 60, to: 1000, panel: { width: 440, top: 0, bottom: 600 }, thing: [] })
    expect([left, width]).toEqual([648, 1000 - 636 - 12 - 16])
  })
})

describe('where a panel of the bar opens', () => {
  it('over the bar, at its button, when there is room and the thing is under it', () => {
    const { place } = ask({ left: 400, top: 520 }, 500, box(500, 590, 1000, 780))
    expect(place).toEqual({ left: 900, top: 520 - GAP - 415, bottom: 520 - GAP, up: true })
  })

  it('under a bar that stands under its thing', () => {
    const thing = box(500, 90, 1000, 200)
    const { place } = ask({ left: 400, top: 212 }, 500, thing)
    expect(place).toEqual({ left: 900, top: 212 + 52 + GAP, bottom: 212 + 52 + GAP + 415, up: false })
  })

  it('past an end, level with the bar\'s top edge, when the thing is under it and there is no room over it', () => {
    const thing = box(410, 210, 1140, 600)
    const { place, rect } = ask({ left: 400, top: 140 }, 600, thing)
    expect(place).toEqual({ left: 400 + 744 + GAP, top: 140, bottom: 140 + 415, up: false })
    expect(covers(rect, thing)).toBe(0)
    // Its button nearer the other end, that one.
    expect(ask({ left: 480, top: 140 }, 100, box(484, 210, 1220, 600)).place.left).toBe(480 - GAP - 336)
  })

  it('under the bar all the same where the thing does not reach as far as its button', () => {
    expect(ask({ left: 400, top: 140 }, 600, box(500, 210, 1000, 600)).place).toMatchObject({ left: 1000, top: 140 + 52 + GAP, up: false })
  })

  it('past an end level with the bar\'s bottom edge where it would leave the window otherwise', () => {
    const thing = box(300, 72, 1300, 480)
    const { place } = ask({ left: 420, top: 492 }, 600, thing, { free: box(72, 72, 1600, 640) })
    expect(place).toEqual({ left: 420 + 744 + GAP, top: 544 - 415, bottom: 544, up: true })
  })

  it('where every place covers something, the least', () => {
    const thing = box(72, 210, 1300, 800)
    const { place, input } = ask({ left: 340, top: 140 }, 100, thing)
    expect(place.left).toBe(340 + 744 + GAP)
    expect(covers(rectOf(place, input), thing)).toBeGreaterThan(0)
  })

  it('at its button when the thing fills the view, and when it is drawn by nothing', () => {
    for (const thing of [box(0, 0, 1600, 900), null]) expect(ask({ left: 428, top: 744 }, 500, thing).place).toEqual({ left: 928, top: 744 - GAP - 415, bottom: 744 - GAP, up: true })
  })

  it('clear of the thing on either side of it, over a docked bar in a narrow window', () => {
    const at = { left: 128, top: 544 }
    const narrow = { free: box(72, 72, 1000, 608) }
    expect(ask(at, 640, box(250, 150, 510, 360), narrow).place.left).toBe(1000 - GAP - 336)
    expect(ask(at, 640, box(700, 150, 960, 360), narrow).place.left).toBe(700 - GAP - 336)
  })

  it('further along the bar than its button, where it covers nothing only there', () => {
    const { place, rect } = ask({ left: 128, top: 544 }, 640, box(430, 90, 840, 330), { free: box(72, 72, 1000, 608) })
    expect(place).toMatchObject({ left: 430 - GAP - 336, bottom: 544 - GAP })
    expect(covers(rect, box(430, 90, 840, 330))).toBe(0)
    // A thing that ends over where the panel would begin is not in its way.
    expect(ask({ left: 128, top: 544 }, 640, box(430, 73, 840, 120), { free: box(72, 72, 1000, 608) }).place.left).toBe(1000 - GAP - 336)
  })

  it('clears a bar of two rows whole, wherever its button is in it', () => {
    const { place } = ask({ left: 332, top: 480, width: 652, height: 98 }, 300, box(400, 590, 700, 600), { panel: LIST })
    expect(place).toMatchObject({ bottom: 480 - GAP, up: true })
    const below = ask({ left: 332, top: 90, width: 652, height: 98 }, 300, null, { panel: LIST })
    expect(below.place).toMatchObject({ top: 90 + 98 + GAP, up: false })
  })

  it('a list takes the place a picker is too high for', () => {
    const at = { left: 400, top: 310 }
    const thing = box(410, 380, 1140, 700)
    expect(ask(at, 500, thing, { panel: LIST }).place).toMatchObject({ bottom: 310 - GAP, up: true })
    expect(ask(at, 500, thing, { panel: { width: 336, height: 600 } }).place.left).toBe(400 + 744 + GAP)
  })

  it('is on no other panel and in the window, or as high as there is room for', () => {
    for (const panel of [PICKER, LIST])
      for (let left = 88; left <= 840; left += 47)
        for (let top = 84; top <= 744; top += 33)
          for (const thing of [box(left + 100, top + 64, left + 600, top + 400), box(left - 300, top - 400, left + 300, top - 12), null]) {
            const { place, rect, input } = ask({ left, top }, 560, thing, { panel })
            const { bar } = input
            expect([rect.left >= free.left + GAP, rect.right <= free.right - GAP, rect.top >= free.top + GAP, rect.bottom <= free.bottom - GAP]).toEqual([true, true, true, true])
            expect(rect.right <= bar.left || rect.left >= bar.right || rect.bottom <= bar.top || rect.top >= bar.bottom).toBe(true)
            expect(place.bottom - place.top).toBeGreaterThanOrEqual(Math.min(panel.height, FAIR_ROOM))
          }
  })

  it('with no place free of the others, over or under it as there is more room', () => {
    const tight = { free: box(316, 72, 1000, 402) }
    expect(ask({ left: 332, top: 292, width: 652, height: 98 }, 500, box(400, 100, 700, 280), tight).place).toMatchObject({ bottom: 292 - GAP, up: true })
    expect(ask({ left: 332, top: 84, width: 652, height: 98 }, 500, null, tight).place).toMatchObject({ top: 84 + 98 + GAP, up: false })
  })
})
