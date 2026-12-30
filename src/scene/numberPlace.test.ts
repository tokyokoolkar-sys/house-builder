// SPEC v57 rule 15: the numbers stand on the outer side of their handles, clear of every handle, the bar and the panels; of two that
// would overlap the farther waits; none jumps by a pixel.
import { describe, expect, it } from 'vitest'
import type { ScreenRect } from '../features/bar/barPlace'
import { placeNumbers, STAY, straightOut, type HandleSpot, type NumberSpot, type Placed } from './numberPlace'

const VIEW: ScreenRect = { left: 0, top: 0, right: 1600, bottom: 900 }
const SIZE = { width: 70, height: 30 }
const REACH = 28
const spot = (x: number, y: number, change: Partial<NumberSpot> = {}): NumberSpot => ({
  handle: { x, y, reach: REACH },
  out: { x: 1, y: 0 },
  size: SIZE,
  far: 10,
  pointed: false,
  held: false,
  quiet: false,
  last: null,
  ...change,
})
const rect = (at: Placed, { size }: Pick<NumberSpot, 'size'> = { size: SIZE }): ScreenRect => ({ left: at.x, top: at.y, right: at.x + size.width, bottom: at.y + size.height })
const place = (spots: NumberSpot[], blocks: ScreenRect[] = [], others: HandleSpot[] = []) => placeNumbers(spots, [...spots.map(({ handle }) => handle), ...others], blocks, VIEW)
const gapTo = ({ left, top, right, bottom }: ScreenRect, { x, y }: HandleSpot) => Math.hypot(x - Math.max(left, Math.min(x, right)), y - Math.max(top, Math.min(y, bottom)))
const overlap = (a: ScreenRect, b: ScreenRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

describe('one number', () => {
  it('stands on the outer side of its handle, clear of it, whichever way that is', () => {
    for (let degrees = 0; degrees < 360; degrees += 5) {
      const out = { x: Math.cos((degrees * Math.PI) / 180), y: Math.sin((degrees * Math.PI) / 180) }
      const [at] = place([spot(800, 450, { out })])
      const box = rect(at!)
      const [dx, dy] = [(box.left + box.right) / 2 - 800, (box.top + box.bottom) / 2 - 450]
      expect(gapTo(box, { x: 800, y: 450, reach: 0 }), `${degrees}`).toBeGreaterThanOrEqual(REACH)
      expect((dx * out.x + dy * out.y) / Math.hypot(dx, dy)).toBeGreaterThan(0.99)
    }
  })

  it('goes round it without a step as the camera turns', () => {
    let last: Placed | null = null
    for (let i = 0; i <= 3600; i++) {
      const angle = (i / 3600) * Math.PI * 2
      const [at] = place([spot(800, 450, { out: { x: Math.cos(angle), y: Math.sin(angle) }, last: last?.turn ?? null })])
      if (last) expect(Math.hypot(at!.x - last.x, at!.y - last.y)).toBeLessThan(3)
      last = at
    }
  })

  it('goes to another side of its handle where a panel or another handle is', () => {
    const panel: ScreenRect = { left: 860, top: 0, right: 1600, bottom: 900 }
    const [beside] = place([spot(800, 450)], [panel])
    expect(beside!.turn).not.toBe(0)
    expect(overlap(rect(beside!), panel)).toBe(false)
    const other = { x: 870, y: 450, reach: REACH }
    const [round] = place([spot(800, 450)], [], [other])
    expect(gapTo(rect(round!), other)).toBeGreaterThanOrEqual(REACH)
  })

  it('an upright arrow close under the top bar has its number lower beside it, not none', () => {
    const bar: ScreenRect = { left: 300, top: 16, right: 1584, bottom: 72 }
    const [at] = place([spot(895, 90, { out: { x: 0, y: -1 } })], [bar])
    expect(at).not.toBeNull()
    expect(overlap(rect(at!), bar)).toBe(false)
  })

  it('is left out where no side is free, and off the view', () => {
    expect(place([spot(800, 450)], [VIEW])).toEqual([null])
    expect(place([spot(2000, 450)])).toEqual([null])
    expect(place([spot(-300, -300)])).toEqual([null])
  })

  it('is seen all the same while it is held or pointed at, in the view', () => {
    for (const change of [{ held: true }, { pointed: true }]) {
      const [at] = place([spot(1595, 450, change)], [VIEW])
      expect(at!.x + SIZE.width).toBeLessThanOrEqual(VIEW.right)
    }
  })
})

describe('several', () => {
  it('of two that would overlap the farther from the eye goes to another side of its handle', () => {
    // A wall seen from its side: the number over the arrow at its foot met the one of its thickness, and was gone with every other side free.
    const near = spot(650, 450, { far: 5, out: { x: -1, y: 0 } })
    const far = spot(600, 510, { far: 8, out: { x: 0, y: -1 }, size: { width: 140, height: 30 } })
    expect(overlap(rect(place([near])[0]!), rect(place([far])[0]!, far))).toBe(true)
    const [first, second] = place([near, far])
    expect([first!.turn, second!.turn > 0]).toEqual([0, true])
    expect(overlap(rect(first!), rect(second!, far))).toBe(false)
  })

  it('where every side is taken the farther is left out, until it is pointed at', () => {
    // Room for one: a slot as high as a number.
    const slot: ScreenRect[] = [{ left: 0, top: 0, right: 1600, bottom: 400 }, { left: 0, top: 500, right: 1600, bottom: 900 }, { left: 0, top: 0, right: 760, bottom: 900 }, { left: 900, top: 0, right: 1600, bottom: 900 }]
    const near = spot(780, 450, { far: 5, handle: { x: 780, y: 450, reach: 1 } })
    const far = spot(785, 450, { far: 8, handle: { x: 785, y: 450, reach: 1 } })
    const shown = (...spots: NumberSpot[]) => placeNumbers(spots, [], slot, VIEW).map((at) => at !== null)
    expect(shown(far)).toEqual([true])
    expect(shown(near, far)).toEqual([true, false])
    expect(shown(far, near)).toEqual([false, true])
    expect(shown(near, { ...far, pointed: true })).toEqual([false, true])
  })

  it('one of an outline with many sides shows only while pointed at', () => {
    expect(place([spot(300, 300, { quiet: true })])).toEqual([null])
    expect(place([spot(300, 300, { quiet: true, pointed: true })])[0]).not.toBeNull()
  })

  it('while a handle is held only its own number shows', () => {
    const shown = place([spot(300, 300), spot(800, 450, { held: true }), spot(1200, 300, { pointed: true })])
    expect(shown.map((at) => at !== null)).toEqual([false, true, false])
  })

  it('over random handles, panels and cameras: clear of every other handle, the panels and one another', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    let shown = 0
    for (let round = 0; round < 2000; round++) {
      const spots = Array.from({ length: 2 + Math.floor(random() * 8) }, () => {
        const angle = random() * Math.PI * 2
        return spot(random() * 1600, random() * 900, { out: { x: Math.cos(angle), y: Math.sin(angle) }, far: random() * 20, last: random() < 0.5 ? null : Math.floor(random() * 5) })
      })
      const blocks = Array.from({ length: 3 }, () => {
        const [left, top] = [random() * 1400, random() * 800]
        return { left, top, right: left + random() * 400, bottom: top + random() * 200 }
      })
      const placed = place(spots, blocks)
      placed.forEach((at, i) => {
        if (!at) return
        shown++
        const box = rect(at)
        for (const block of blocks) expect(overlap(box, block)).toBe(false)
        spots.forEach((other, k) => {
          // Half a pixel: the place is rounded.
          expect(gapTo(box, other.handle)).toBeGreaterThanOrEqual(REACH - 0.75)
          if (k !== i && placed[k]) expect(overlap(box, rect(placed[k]))).toBe(false)
        })
      })
    }
    expect(shown).toBeGreaterThan(2000)
  })
})

describe('a camera that trembles', () => {
  /** How often it comes, goes or changes side while its handle shakes by a pixel round every place of a slow move. */
  function changes(spotsAt: (x: number) => NumberSpot[], blocks: ScreenRect[], watched: number): number {
    let count = 0
    let last: (number | null)[] = spotsAt(0).map(() => null)
    let before: number | null = null
    for (let x = 0; x < 300; x += 0.5)
      for (const shake of [0, 1, 0, -1, 0]) {
        const spots = spotsAt(x + shake).map((one, i) => ({ ...one, last: last[i] }))
        const placed = placeNumbers(spots, spots.map(({ handle }) => handle), blocks, VIEW)
        last = placed.map((at) => at?.turn ?? null)
        if (last[watched] !== before) count++
        before = last[watched]
      }
    return count
  }

  it('makes a number that nears a panel change its side once and no more', () => {
    const panel: ScreenRect = { left: 900, top: 0, right: 1600, bottom: 900 }
    // Shown; then to one side after the other as the room goes, and away at the last.
    expect(changes((x) => [spot(650 + x, 450)], [panel], 0)).toBeLessThanOrEqual(6)
  })

  it('makes one that passes over another go once and come back once', () => {
    expect(changes((x) => [spot(700, 450, { far: 5, handle: { x: 700, y: 450, reach: 1 } }), spot(600 + x, 455, { far: 9, handle: { x: 600 + x, y: 455, reach: 1 } })], [], 1)).toBeLessThanOrEqual(8)
  })

  it('two as far from the eye as each other do not take turns', () => {
    let last: (number | null)[] = [null, null]
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const spots = [spot(800, 450, { far: 10 + (i % 2) * 0.1 }), spot(800, 460, { far: 10.05, handle: { x: 800, y: 460, reach: 1 } })].map((one, k) => ({ ...one, last: last[k] }))
      last = placeNumbers(spots, [], [], VIEW).map((at) => at?.turn ?? null)
      if (i > 0) seen.add(JSON.stringify(last))
    }
    expect(seen.size).toBe(1)
  })

  it('nor where one of them has gone to another side', () => {
    // Both are shown now, so which of them is asked first must not change with a hair of distance.
    let last: (number | null)[] = [null, null]
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const spots = [spot(650, 450, { far: 10 + (i % 2) * 0.1, out: { x: -1, y: 0 } }), spot(600, 510, { far: 10.05, out: { x: 0, y: -1 } })].map((one, k) => ({ ...one, last: last[k] }))
      last = place(spots).map((at) => at?.turn ?? null)
      if (i > 0) seen.add(JSON.stringify(last))
    }
    expect([seen.size, last.includes(null)]).toEqual([1, false])
  })
})

it('what the bar keeps clear of does not know of the bar: straight out, shown or not', () => {
  const one = spot(800, 450)
  const [at] = place([one])
  expect(straightOut(one).left).toBeCloseTo(at!.x, 0)
  expect(STAY).toBeGreaterThan(0)
})
