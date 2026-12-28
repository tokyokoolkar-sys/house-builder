// v55 (SPEC v55 rules 11 to 13): which sides of a stair are open, and the handrails that follow them.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { stairRise } from '../../core/levels'
import { stairPlan } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2, Wall } from '../../core/types'
import { stairRails } from './handrails'
import { openSides } from './openSides'

const at = (x: number, z: number): Vec2 => ({ x, z })
const chalk = { kind: 'plaster' as const, color: 'chalk' as const }
const wall = (id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall => ({ id, levelId: 'ground', a, b, bulge: 0, finish: { left: chalk, right: chalk }, ...patch })
/** Climbs +x from the origin, 1 m wide: its right is +z, its sides at z = -0.5 and 0.5; 18 steps, 4.76 m of treads. */
const straight: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), handrail: 'auto' }
/** Two levels of 3 m, a slab between: the climb is 3.2 m. */
function house(walls: Wall[], stair: Stair = straight): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'up', height: 3 },
  ]
  doc.walls = Object.fromEntries(walls.map((one) => [one.id, one]))
  doc.stairs = { s: stair }
  return doc
}
const rails = (doc: HouseDoc, stair = doc.stairs.s) => stairRails(stair, stairPlan(stair, stairRise(doc, stair)), openSides(doc, stair))
const LENGTH = 17 * 0.28
/** A wall's middle line when its face touches the stair's side. */
const RIGHT = 0.575

describe('openSides (rule 11)', () => {
  it('free in a room: both sides, the handrails of "both"', () => {
    const doc = house([wall('far', at(-1, 2), at(6, 2))])
    const [{ left, right }] = openSides(doc, straight).flights
    for (const side of [left, right]) {
      expect(side).toHaveLength(1)
      expect(side[0][0]).toBe(0)
      expect(side[0][1]).toBeCloseTo(LENGTH)
    }
    expect(rails(doc)).toEqual(rails(doc, { ...straight, handrail: 'both' }))
  })

  it('along a wall: the other side alone, up to the last step under the ceiling', () => {
    for (const [z, open] of [[RIGHT, 'left'], [-RIGHT, 'right']] as const) {
      const doc = house([wall('w', at(-1, z), at(6, z))])
      expect(rails(doc).map(({ side }) => side)).toEqual([open])
    }
  })

  it('0.15 m off is a wall beside it, 0.16 m off is not', () => {
    const off = (gap: number) => rails(house([wall('w', at(-1, RIGHT + gap), at(6, RIGHT + gap))])).map(({ side }) => side)
    expect(off(0.15)).toEqual(['left'])
    expect(off(0.16)).toEqual(['left', 'right'])
  })

  it('between two walls: one handrail, on the right going up', () => {
    const doc = house([wall('a', at(-1, RIGHT), at(6, RIGHT)), wall('b', at(-1, -RIGHT), at(6, -RIGHT))])
    expect(openSides(doc, straight).flights).toEqual([{ left: [], right: [] }])
    expect(rails(doc)).toEqual(rails(doc, { ...straight, handrail: 'right' }))
  })

  it('along a wall that ends halfway: from the first step whose middle is past it', () => {
    const doc = house([wall('w', at(-1, RIGHT), at(2.24, RIGHT))])
    const [{ right }] = openSides(doc, straight).flights
    expect(right).toHaveLength(1)
    expect(right[0][0]).toBeCloseTo(8 * 0.28)
    const [, rail] = rails(doc)
    expect(rail.side).toBe('right')
    expect(rail.points[0].f).toBeCloseTo(8 * 0.28)
    expect(rail.points.at(-1)!.f).toBeCloseTo(LENGTH)
  })

  it('broken by a wall in the middle: two handrails on that side, each with its ends', () => {
    const doc = house([wall('w', at(1.68, RIGHT), at(2.8, RIGHT))])
    const right = rails(doc).filter(({ side }) => side === 'right')
    expect(right.map(({ points }) => points.length)).toEqual([2, 2])
    expect(right[0].points[1].f).toBeCloseTo(1.68)
    expect(right[1].points[0].f).toBeCloseTo(2.8)
  })

  it('beside a low wall: closed while it rises 0.9 m over the step', () => {
    // 1.5 m high: the steps up to 0.6 m, the first three.
    const doc = house([wall('w', at(-1, RIGHT), at(6, RIGHT), { low: 1.5 })])
    expect(openSides(doc, straight).flights[0].right[0][0]).toBeCloseTo(3 * 0.28)
  })

  it('on a platform: the wall is measured from the platform', () => {
    // 0.45 m up, the wall rises 1.05 m over the stair's bottom: no step has 0.9 m but one under 0.15 m.
    const raised = { ...straight, base: 0.45 }
    const doc = house([wall('w', at(-1, RIGHT), at(6, RIGHT), { low: 1.5 })], raised)
    expect(openSides(doc, raised).flights[0].right[0][0]).toBe(0)
  })

  it('at most 0.3 m left open is closed', () => {
    const upTo = (x: number) => openSides(house([wall('w', at(-1, RIGHT), at(x, RIGHT))]), straight).flights[0].right
    expect(upTo(LENGTH - 0.28)).toEqual([])
    expect(upTo(LENGTH - 0.56)).toHaveLength(1)
  })

  it('a landing in a corner: the handrail stops at its edges and goes on after it', () => {
    // 6 steps along x, a landing from 1.4 to 2.4, and on along +z.
    const turning: Stair = { ...straight, bends: [{ steps: 6, turn: 'right' }] }
    const doc = house([wall('back', at(1.4, -RIGHT), at(2.475, -RIGHT)), wall('end', at(2.475, -RIGHT), at(2.475, 0.5))], turning)
    const { landings, flights } = openSides(doc, turning)
    expect(landings).toEqual([[[], []]])
    expect(flights.every(({ left, right }) => left.length === 1 && right.length === 1)).toBe(true)
    const left = rails(doc).filter(({ side }) => side === 'left')
    expect(left.map(({ points }) => points.length)).toEqual([2, 2])
    // Free, it is one rail round the corner.
    const free = rails(house([], turning)).filter(({ side }) => side === 'left')
    expect(free).toHaveLength(1)
    expect(free[0].points).toHaveLength(5)
  })

  it('a flight of one tread is open where no wall is', () => {
    const short: Stair = { ...straight, bends: [{ steps: 2, turn: 'left' }] }
    expect(openSides(house([], short), short).flights[0]).toEqual({ left: [[0, 0.28]], right: [[0, 0.28]] })
  })

  it('beside a short flight a wall counts by its own length, past the flight too', () => {
    // One tread, from 0 to 0.28; the wall runs on past both its ends.
    const short: Stair = { ...straight, bends: [{ steps: 2, turn: 'right' }] }
    const along = (z: number, stair = short, from = -1, to = 1.3) => openSides(house([wall('w', at(from, z), at(to, z))], stair), stair)
    expect(along(-RIGHT).flights[0]).toEqual({ left: [], right: [[0, 0.28]] })
    expect(along(RIGHT).flights[0]).toEqual({ left: [[0, 0.28]], right: [] })
    // As deep as the 0.3 m a wall's end may be.
    const deep: Stair = { ...short, going: 0.3 }
    expect(along(-RIGHT, deep).flights[0]).toEqual({ left: [], right: [[0, 0.3]] })
    // Two treads, 0.56 m.
    expect(along(-RIGHT, { ...short, bends: [{ steps: 3, turn: 'right' }] }).flights[0].left).toEqual([])
  })

  it('beside a landing and the last step before it: the handrail ends at that step', () => {
    // 9 steps along x: treads to 2.24, the landing on to 3.24.
    const turning: Stair = { ...straight, bends: [{ steps: 9, turn: 'right' }] }
    const { flights, landings } = openSides(house([wall('w', at(1.96, -RIGHT), at(3.4, -RIGHT))], turning), turning)
    expect(flights[0].left).toHaveLength(1)
    expect(flights[0].left[0][1]).toBeCloseTo(1.96)
    expect(landings[0][0]).toEqual([])
  })

  it('beside a flight of 2 steps in the middle and at the end', () => {
    // To x 1.4, a landing to 2.4, one tread along z from 0.5 to 0.78, a landing to 1.78, and on along x.
    const middle: Stair = { ...straight, bends: [{ steps: 6, turn: 'right' }, { steps: 2, turn: 'left' }] }
    const found = openSides(house([wall('w', at(1.325, 0.5), at(1.325, 1.78))], middle), middle)
    expect(found.flights[1].right).toEqual([])
    expect(found.flights[1].left).toHaveLength(1)
    // 16 steps to x 4.2, a landing to 5.2, and the last tread along z.
    const last: Stair = { ...straight, bends: [{ steps: 16, turn: 'right' }] }
    const end = openSides(house([wall('w', at(5.275, -1), at(5.275, 3))], last), last)
    expect(end.flights[1].left).toEqual([])
    expect(end.flights[1].right).toHaveLength(1)
  })

  it('a wall that only ends at a side, square to it, closes nothing', () => {
    const short: Stair = { ...straight, bends: [{ steps: 2, turn: 'right' }] }
    for (const stair of [straight, short]) {
      const [{ left, right }] = openSides(house([wall('w', at(0.14, -0.5), at(0.14, -3)), wall('v', at(0.14, 0.5), at(0.14, 3))], stair), stair).flights
      expect([left.length, right.length]).toEqual([1, 1])
      expect([left[0][0], right[0][0]]).toEqual([0, 0])
    }
  })

  it('a wall along the line of the side that stops where the flight starts closes none of it', () => {
    const [{ right }] = openSides(house([wall('w', at(-3, RIGHT), at(0, RIGHT))]), straight).flights
    expect(right[0][0]).toBe(0)
    expect(right[0][1]).toBeCloseTo(LENGTH)
  })

  it('a spiral has its outer handrail', () => {
    const spiral: Stair = { ...straight, kind: 'spiral' }
    expect(rails(house([], spiral)).map(({ side }) => side)).toEqual(['outer'])
  })
})

describe('handrails round every landing (rule 12)', () => {
  const plan = (bends: Stair['bends']) => stairPlan({ width: 1, going: undefined, bends }, 3.2)

  it('one rail a side, round the outside of each turn and straight on inside it', () => {
    const zigzag = plan([{ steps: 6, turn: 'right' }, { steps: 6, turn: 'left' }])
    const [left, right] = stairRails({ width: 1, handrail: 'both' }, zigzag)
    // Three flights of two points; the left has the first landing's corner, the right the second's.
    expect([left.points.length, right.points.length]).toEqual([7, 7])
    const corner = zigzag.landings[0]
    expect(left.points[2]).toMatchObject({ f: corner.to.f - 0.025, y: corner.top + 0.9 })
  })

  it('over the well of a half turn the inner rail goes straight across', () => {
    const [left, right] = stairRails({ width: 1, handrail: 'both' }, plan([{ steps: 9, turn: 'right', half: true }]))
    expect([left.points.length, right.points.length]).toEqual([6, 4])
    expect(right.points[2].s - right.points[1].s).toBeCloseTo(0.1 + 2 * 0.025)
    expect(right.points[2].f).toBeCloseTo(right.points[1].f)
  })
})
