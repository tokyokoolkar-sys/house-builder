// v55 (SPEC v55 rule 37): where the bar stands.
import { describe, expect, it } from 'vitest'
import { barPlace, CLEAR, EDGE_GAP, SIDE_GAP, STAY_PX, type BarPlaceInput, type BarSpot } from './barPlace'

const view = { width: 1600, height: 900 }
const bar = { width: 700, height: 52 }
/** the top bar ends at 72, the row of tools begins at 808 */
const base = { bar, view, left: 0, right: 1600, ceiling: 72, floor: 808, last: null }
const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })
const DOCKED = { x: 450, y: 808 - EDGE_GAP - 52, spot: 'docked' }

describe('where the bar stands', () => {
  it('stands above the thing and its arrows, in the middle over them', () => {
    expect(barPlace({ ...base, target: box(600, 400, 1000, 600) })).toEqual({ x: 450, y: 400 - CLEAR - 52, spot: 'above' })
  })

  it('goes below when there is no room above, and over the row of tools when there is none there either', () => {
    expect(barPlace({ ...base, target: box(600, 100, 1000, 400) })).toEqual({ x: 450, y: 400 + CLEAR, spot: 'below' })
    expect(barPlace({ ...base, target: box(600, 100, 1000, 780) })).toEqual(DOCKED)
  })

  it('stands over the row of tools when the thing fills the view, is out of it or behind the camera, or the window is narrow', () => {
    for (const target of [box(100, 300, 1500, 400), box(1700, 300, 1900, 400), box(600, -300, 900, -20), box(600, 920, 900, 1200), null]) expect(barPlace({ ...base, target })).toEqual(DOCKED)
    const narrow = barPlace({ ...base, view: { width: 1000, height: 700 }, right: 1000, floor: 608, target: box(400, 300, 600, 400) })
    expect(narrow).toEqual({ x: 150, y: 608 - EDGE_GAP - 52, spot: 'docked' })
  })

  it('with the strip open the room ends at its top', () => {
    const target = box(600, 100, 1000, 500)
    expect(barPlace({ ...base, target }).spot).toBe('below')
    expect(barPlace({ ...base, target, floor: 560 }).spot).toBe('docked')
  })

  it('keeps clear of the edges, of the storeys and More at the left, and of the row of tools', () => {
    expect(barPlace({ ...base, target: box(0, 400, 60, 500) }).x).toBe(SIDE_GAP)
    expect(barPlace({ ...base, left: 340, target: box(0, 400, 60, 500) }).x).toBe(340 + SIDE_GAP)
    expect(barPlace({ ...base, target: box(1500, 400, 1590, 500) }).x).toBe(1600 - 700 - SIDE_GAP)
    // Its top just over the window's foot: the bar stays over the tools all the same.
    expect(barPlace({ ...base, target: box(600, 880, 900, 1200) }).y).toBeLessThanOrEqual(DOCKED.y)
  })

  it('goes left of a brief that stands in the corner, and slides back to its place under it', () => {
    const corner = { left: 1200, bottom: 300 }
    const at = (y: number) => barPlace({ ...base, corner, target: box(1300, y + 52 + CLEAR, 1500, y + 80 + CLEAR) }).x
    expect(at(200)).toBe(1200 - 700 - SIDE_GAP)
    expect(at(300 + EDGE_GAP)).toBe(1200 - 700 - SIDE_GAP)
    expect(at(500)).toBe(1600 - 700 - SIDE_GAP)
    for (let y = 100; y < 600; y++) expect(Math.abs(at(y + 1) - at(y))).toBeLessThanOrEqual(5)
    expect(barPlace({ ...base, corner, target: null })).toEqual(DOCKED)
  })

  it('a bar wider than its room starts at the left of it', () => {
    expect(barPlace({ ...base, bar: { width: 1500, height: 52 }, left: 340, target: null }).x).toBe(340 + SIDE_GAP)
  })
})

describe('a camera that moves by a pixel', () => {
  /** The places taken one after the other, each knowing the last, as in the frame loop. */
  function walk(targets: BarPlaceInput['target'][], more: Partial<BarPlaceInput> = {}): BarSpot[] {
    let last: BarSpot | null = null
    return targets.map((target) => (last = barPlace({ ...base, ...more, target, last }).spot))
  }
  const changes = (spots: BarSpot[]) => spots.filter((spot, i) => i > 0 && spot !== spots[i - 1]).length
  /** to and fro by a pixel round each place of a long way */
  const tremble = (make: (at: number) => BarPlaceInput['target']) =>
    Array.from({ length: 900 }, (_, i) => [make(i), make(i + 1), make(i), make(i + 1), make(i)]).flat()

  it('never sends it to and fro between two places', () => {
    // Up the screen past the top bar, and the same with too little room under it.
    expect(changes(walk(tremble((i) => box(600, 700 - i, 1000, 900 - i))))).toBeLessThanOrEqual(3)
    expect(changes(walk(tremble((i) => box(600, 400 - i / 2, 1000, 1000 - i / 2))))).toBeLessThanOrEqual(3)
    // Growing until it fills the view, and out of the view at the side.
    expect(changes(walk(tremble((i) => box(800 - i, 420, 800 + i, 480))))).toBe(1)
    expect(changes(walk(tremble((i) => box(1200 + i, 420, 1400 + i, 480))))).toBe(1)
  })

  it('leaves a place only once another is better by a margin', () => {
    const spot = (top: number, last: BarSpot) => barPlace({ ...base, last, target: box(600, top, 1000, top + 200) }).spot
    const least = 72 + EDGE_GAP + 52 + CLEAR
    expect(spot(least, 'above')).toBe('above')
    expect(spot(least - 1, 'above')).toBe('below')
    expect(spot(least + STAY_PX - 1, 'below')).toBe('below')
    expect(spot(least + STAY_PX, 'below')).toBe('above')
  })
})
