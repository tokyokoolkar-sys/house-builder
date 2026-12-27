// v55 (SPEC v55 rules 26 to 30): what each arrow's pull makes of a stair, and the sentence where it stops.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairClimb, stairRise } from '../../core/levels'
import { stairArrival, stairBends, stairDirection, stairFootprint, stairPlan } from '../../core/stairs'
import type { FloorShape, HouseDoc, Stair, StairBend } from '../../core/types'
import { STAIR_TOO_FEW } from './stairFit'
import { STAIR_OFF_LOT, STAIR_THROUGH_WALL, stairProblem } from './stairRules'
import { bending, climbing, shapeName, shapeWords, sliding, STAIR_NO_FOOTING, swinging, widening, widenSide, type Shaped } from './stairShape'

const quarter = (steps: number, turn: 'left' | 'right'): StairBend => ({ steps, turn })
const half = (steps: number, turn: 'left' | 'right'): StairBend => ({ steps, turn, half: true })
const base: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
const chalk = { kind: 'plaster' as const, color: 'chalk' as const }

/** A house with a storey over the ground, these walls [x1, z1, x2, z2] and these platforms on it. */
function house(walls: number[][] = [], platforms: [number, number[]][] = [], upstairs = true): HouseDoc {
  const doc = emptyDoc()
  if (upstairs) doc.levels.push({ id: 'up', height: doc.levels[0].height })
  walls.forEach(([x1, z1, x2, z2], i) => {
    doc.walls[`w${i}`] = { id: `w${i}`, levelId: 'ground', a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, bulge: 0, finish: { left: chalk, right: chalk } }
  })
  platforms.forEach(([height, [x1, z1, x2, z2]], i) => {
    const nodes = [{ x: x1, z: z1 }, { x: x2, z: z1 }, { x: x2, z: z2 }, { x: x1, z: z2 }]
    doc.floors[`p${i}`] = { id: `p${i}`, levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor(), height, sideFinish: chalk } as FloorShape
  })
  return doc
}

/** The middle of the head's edge, its height, and the way the last flight climbs. */
function head(doc: HouseDoc, stair: Stair) {
  const rise = stairRise(doc, stair)
  const [[a, b]] = stairArrival({ ...stair, going: stair.going }, rise)
  const last = stairPlan(stair, rise).flights.at(-1)!
  const way = stairDirection(stair.dir)
  return [(a.x + b.x) / 2, (stair.base ?? 0) + rise, (a.z + b.z) / 2, way.x * last.along.f - way.z * last.along.s, way.z * last.along.f + way.x * last.along.s]
}
function expectHeadKept(doc: HouseDoc, was: Stair, now: Stair) {
  const before = head(doc, was)
  head(doc, now).forEach((value, i) => expect(Math.abs(value - before[i])).toBeLessThan(1.01e-6))
}
const bendsOf = (doc: HouseDoc, { stair }: Shaped) => stairBends(stair, stairRise(doc, stair))
const DIRS = [0, 1, 2, 3] as const

describe('bending a flight (rule 26)', () => {
  it('is as it was under 0.35 m, a quarter landing from there, a half one from 1.3 m, and back', () => {
    const doc = house()
    const pull = bending(doc, base, 0)
    for (const by of [0, 0.34, -0.34]) expect(pull(by)).toEqual({ stair: base, stopped: null })
    expect(bendsOf(doc, pull(0.35))).toEqual([quarter(9, 'right')])
    expect(bendsOf(doc, pull(1.29))).toEqual([quarter(9, 'right')])
    expect(bendsOf(doc, pull(1.3))).toEqual([half(9, 'right')])
    expect(bendsOf(doc, pull(-1.3))).toEqual([half(9, 'left')])
    expect(pull(0.1).stair).toBe(base)
  })

  it.each(DIRS)('takes the foot to the side pulled to and keeps the head, climbing way %i', (dir) => {
    const doc = house()
    const stair = { ...base, dir }
    const along = stairDirection(dir)
    const right = { x: -along.z, z: along.x }
    for (const pull of [0.5, -0.5, 1.5, -1.5]) {
      const { stair: next, stopped } = bending(doc, stair, 0)(pull)
      expect(stopped).toBeNull()
      expect(Math.sign(next.at.x * right.x + next.at.z * right.z)).toBe(Math.sign(pull))
      expectHeadKept(doc, stair, next)
    }
  })

  it('bends any flight of a stair with landings, and the others keep their steps', () => {
    const doc = house()
    const stair: Stair = { ...base, bends: [quarter(5, 'left')] }
    const upper = bending(doc, stair, 1)(0.5)
    expect(bendsOf(doc, upper).map((bend) => bend.steps)).toEqual([5, 6])
    const lower = bending(doc, { ...base, bends: [quarter(12, 'left')] }, 0)(-0.5)
    expect(bendsOf(doc, lower).map((bend) => bend.steps)).toEqual([6, 6])
    expectHeadKept(doc, stair, upper.stair)
  })

  describe('the foot goes to the side pulled to, whatever lies under it', () => {
    /** How far the foot stands to the right of where `by` is pulled from, seen climbing the flight. */
    const across = (doc: HouseDoc, stair: Stair, flight: number, by: number) => {
      const { along } = stairPlan(stair, stairRise(doc, stair)).flights[flight]
      const way = stairDirection(stair.dir)
      const to = { x: way.x * along.f - way.z * along.s, z: way.z * along.f + way.x * along.s }
      const shaped = bending(doc, stair, flight)(by)
      expect(shaped.stopped).toBeNull()
      return (shaped.stair.at.x - stair.at.x) * -to.z + (shaped.stair.at.z - stair.at.z) * to.x
    }
    const narrow: Stair = { ...base, width: 0.8 }
    /** The platform's corners from the foot, turned with the climb. */
    const under = ({ x, z }: Stair['at'], dir: Stair['dir'], [back, on, wide]: number[]): [number, number[]] => {
      const { x: fx, z: fz } = stairDirection(dir)
      const xs = [x - fx * back - fz * wide, x + fx * on + fz * wide]
      const zs = [z - fz * back - fx * wide, z + fz * on + fx * wide]
      return [1, [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]]
    }

    it.each(DIRS)('off a platform its foot leaves, climbing way %i, near the middle of the lot and far from it', (dir) => {
      for (const at of [{ x: 0, z: 0 }, { x: 5, z: -5 }, { x: -5, z: 5 }]) {
        const doc = house([], [under(at, dir, [2, 1, 2])])
        const stair: Stair = { ...narrow, at, dir, base: 1 }
        for (const by of [0.5, 1.5]) {
          expect(across(doc, stair, 0, by)).toBeGreaterThan(0.5)
          expect(across(doc, stair, 0, -by)).toBeLessThan(-0.5)
        }
      }
    })

    it.each(DIRS)('with no platform, a flight that is not the first too, climbing way %i', (dir) => {
      const doc = house()
      for (const at of [{ x: 0, z: 0 }, { x: 4, z: -4 }]) {
        for (const by of [0.5, 1.5]) {
          expect(across(doc, { ...narrow, at, dir }, 0, by)).toBeGreaterThan(0.5)
          expect(across(doc, { ...narrow, at, dir }, 0, -by)).toBeLessThan(-0.5)
          const bent: Stair = { ...narrow, at, dir, bends: [quarter(6, 'left')] }
          expect(across(doc, bent, 1, by)).toBeGreaterThan(across(doc, bent, 1, -by))
        }
      }
    })
  })

  it('takes the nearest step at which the landing fits when the middle does not', () => {
    // Straight up from x 0 to 4.76; a wall across at x 2.6 leaves the middle's landing (1.24 to 2.24, seen from the foot) no way to the right.
    const doc = house([[1.5, 1.2, 1.5, 4]])
    const { stair, stopped } = bending(doc, base, 0)(0.5)
    expect(stopped).toBeNull()
    expect(stairProblem(doc, stair)).toBeNull()
    const [{ steps }] = stairBends(stair, stairRise(doc, stair))
    expect(steps).not.toBe(9)
    const nearer = [9, 8, 10, 7, 11, 6, 12, 5, 13, 4, 14, 3, 15, 2, 16]
    for (const other of nearer.slice(0, nearer.indexOf(steps))) {
      const [bend] = stairBends(stair, stairRise(doc, stair))
      const tried = bending({ ...doc, walls: {} }, base, 0)(0.5).stair
      // The same landing with that many steps under it is what the wall refused.
      const shift = (other - 9) * 0.28
      const moved = { ...tried, bends: [{ ...bend, steps: other }], at: { x: tried.at.x + shift, z: tried.at.z + shift } }
      expect(stairProblem(doc, moved)).toBe(STAIR_THROUGH_WALL)
    }
  })

  it('between two walls it stays as it is and says why; where only a half one is refused the quarter one stays', () => {
    const doc = house([[-1, 0.6, 6, 0.6], [-1, -0.6, 6, -0.6]])
    expect(bending(doc, base, 0)(0.5)).toEqual({ stair: base, stopped: STAIR_THROUGH_WALL })
    // The head 0.5 m from the lot's edge leaves no room for the landing of a stair that turns right round under it.
    const lot = house()
    const edge = { ...base, at: { x: 0, z: 10.6 } }
    const pulled = bending(lot, edge, 0)
    expect(pulled(1.5).stopped).toBe(STAIR_OFF_LOT)
    expect(pulled(1.5).stair).toEqual(pulled(0.5).stair)
  })

  it('writes an old L and an old U as landings, the U with its flights side by side', () => {
    const doc = house()
    const l = bending(doc, { ...base, kind: 'l', turn: 'right', split: 6 }, 1)(0.5)
    expect(l.stopped).toBeNull()
    expect(l.stair).not.toHaveProperty('kind')
    expect(l.stair).not.toHaveProperty('split')
    expect(l.stair.bends).toMatchObject([{ steps: 6, turn: 'right' }, { steps: 6 }])
    const u = bending(doc, { ...base, kind: 'u', turn: 'left', split: 4 }, 1)(-0.5)
    expect(u.stair.bends?.[0]).toEqual({ steps: 4, turn: 'left', half: true, close: true })
  })

  it('seats the foot anew on a platform it comes to stand on, the head still where it was', () => {
    const free = bending(house(), base, 0)(0.5).stair
    const doc = house([], [[0.4, [free.at.x - 1.5, free.at.z - 1, free.at.x + 1, free.at.z + 1]]])
    const { stair, stopped } = bending(doc, base, 0)(0.5)
    expect(stopped).toBeNull()
    expect(stair.base).toBe(0.4)
    expectHeadKept(doc, base, stair)
  })
})

describe('sliding a landing (rule 27)', () => {
  const stair: Stair = { ...base, bends: [quarter(6, 'left'), quarter(6, 'right')] }

  it('gives steps from the flight above to the one below, and back, the head kept', () => {
    const doc = house()
    const up = sliding(doc, stair, 0)(2)
    expect(up.stopped).toBeNull()
    expect(bendsOf(doc, up).map((bend) => bend.steps)).toEqual([8, 4])
    expectHeadKept(doc, stair, up.stair)
    expect(bendsOf(doc, sliding(doc, stair, 1)(-1)).map((bend) => bend.steps)).toEqual([6, 5])
    expect(sliding(doc, stair, 0)(0).stair).toBe(stair)
  })

  it('stops at 2 steps on either side, and at the last step before a wall', () => {
    const doc = house()
    const all = stairPlan(stair, stairRise(doc, stair)).risers
    const down = sliding(doc, { ...base, bends: [quarter(9, 'left')] }, 0)(-40)
    expect(bendsOf(doc, down)[0].steps).toBe(2)
    expect(down.stopped).toBe(STAIR_TOO_FEW)
    expect(bendsOf(doc, sliding(doc, { ...base, bends: [quarter(9, 'left')] }, 0)(40))[0].steps).toBe(all - 2)
    // An L whose first flight climbs +x; the wall stands 1 m behind its foot.
    const l: Stair = { ...base, bends: [quarter(9, 'left')] }
    const walled = house([[-1, -3, -1, 3]])
    const stopped = sliding(walled, l, 0)(8)
    expect(stopped.stopped).toBe(STAIR_THROUGH_WALL)
    expect(bendsOf(walled, stopped)[0].steps).toBe(12)
    expect(stairFootprint(stopped.stair, stairRise(walled, stopped.stair)).every((p) => p.x > -0.93)).toBe(true)
  })
})

describe('swinging the first flight (rule 28)', () => {
  const l: Stair = { ...base, bends: [quarter(9, 'left')] }

  it('takes each of its five places when the pointer is at it, the head kept', () => {
    const doc = house()
    const swing = swinging(doc, l)
    // Every place's foot, from the bends themselves.
    const landings: StairBend[][] = [[quarter(9, 'left')], [quarter(9, 'right')], [half(9, 'left')], [half(9, 'right')], []]
    const straight = swing({ x: l.at.x + 3, z: l.at.z + 3 }).stair
    expect(straight.bends).toEqual([])
    for (const bends of landings) {
      const goal = bends.length === 0 ? straight : bending(doc, straight, 0)((bends[0].turn === 'right' ? 1 : -1) * (bends[0].half ? 1.5 : 0.5)).stair
      const { stair, stopped } = swing(goal.at)
      expect(stopped).toBeNull()
      expect(stair.bends).toEqual(bends)
      expect(stair.at).toEqual(goal.at)
      expectHeadKept(doc, l, stair)
    }
    expect(swing(l.at).stair).toBe(l)
  })

  it('straight on joins the first two flights, one landing at a time until none is left', () => {
    const doc = house()
    let stair: Stair = { ...base, at: { x: 0, z: 0 }, bends: [quarter(4, 'left'), quarter(4, 'right'), quarter(4, 'left'), quarter(3, 'right')] }
    expect(stairProblem(doc, stair)).toBeNull()
    for (const steps of [[8, 4, 3], [12, 3], [15], []]) {
      const rise = stairRise(doc, stair)
      const plan = stairPlan(stair, rise)
      // Where the foot is when the first flight lies in line with the second.
      const merged = swinging(doc, stair)
      const [, second] = plan.flights
      const along = stairDirection(((stair.dir + (second.along.s === 1 ? 1 : 3)) % 4) as Stair['dir'])
      const corner = plan.landings[0]
      const middle = { f: (corner.from.f + corner.to.f) / 2, s: (corner.from.s + corner.to.s) / 2 }
      const right = stairDirection(((stair.dir + 1) % 4) as Stair['dir'])
      const way = stairDirection(stair.dir)
      const run = plan.flights[0].risers * 0.28
      const foot = { x: stair.at.x + way.x * middle.f + right.x * middle.s - along.x * run, z: stair.at.z + way.z * middle.f + right.z * middle.s - along.z * run }
      const next = merged(foot)
      expect(next.stopped).toBeNull()
      expect(bendsOf(doc, next).map((bend) => bend.steps)).toEqual(steps)
      expectHeadKept(doc, stair, next.stair)
      stair = next.stair
    }
  })

  it('goes to the nearest place that fits, and says why a nearer one does not', () => {
    const free = house()
    const other = bending(free, swinging(free, l)({ x: 3, z: 3 }).stair, 0)(0.5).stair
    const doc = house([[other.at.x - 0.2, other.at.z - 2, other.at.x - 0.2, other.at.z + 2]])
    expect(stairProblem(doc, other)).toBe(STAIR_THROUGH_WALL)
    const { stair, stopped } = swinging(doc, l)(other.at)
    expect(stopped).toBe(STAIR_THROUGH_WALL)
    expect(stairProblem(doc, stair)).toBeNull()
  })

  it('says so where the nearest place has no footing for it', () => {
    // On the platform its climb is shorter and its foot further on, past the edge; off it the foot is back over the platform.
    const doc = house([], [[1, [0, -4, 2, -1]]])
    const stair: Stair = { ...base, bends: [quarter(9, 'left')] }
    const { stair: next, stopped } = swinging(doc, stair)({ x: 1.64, z: -2.74 })
    expect(stopped).toBe(STAIR_NO_FOOTING)
    expect(stairProblem(doc, next)).toBeNull()
  })

  it('an old U swings to its other side with its flights side by side still', () => {
    const doc = house()
    const u: Stair = { ...base, kind: 'u', turn: 'left', split: 9 }
    const { stair } = swinging(doc, u)({ x: u.at.x, z: u.at.z - 2 })
    expect(stair.bends).toEqual([{ steps: 9, turn: 'right', half: true, close: true }])
    expectHeadKept(doc, u, stair)
  })
})

describe('the width (rule 29)', () => {
  it('widenSide moves the foot by half the change toward the side pulled, for every way it climbs', () => {
    expect(widenSide(base, 'right', 1.2)).toEqual({ width: 1.2, at: { x: 0, z: 0.1 } })
    expect(widenSide(base, 'left', 0.9)).toEqual({ width: 0.9, at: { x: 0, z: 0.05 } })
    for (const dir of DIRS) {
      const before = { ...base, dir, at: { x: 1, z: 2 } }
      const [, , leftHead, leftFoot] = stairFootprint(before, 3)
      const [, , headAfter, footAfter] = stairFootprint({ ...before, ...widenSide(before, 'right', 1.15) }, 3)
      for (const [p, q] of [[headAfter, leftHead], [footAfter, leftFoot]]) {
        expect(p.x).toBeCloseTo(q.x)
        expect(p.z).toBeCloseTo(q.z)
      }
    }
  })

  it('at the first flight the other side stays, and it stops just short of a wall with the wall as the reason', () => {
    const doc = house([[-1, 0.65, 6, 0.65]])
    const { stair, stopped } = widening(doc, base, 'foot', 'right')(1.6, 0.05)
    expect(stopped).toBe(STAIR_THROUGH_WALL)
    expect(stair.width).toBe(1.05)
    expect(stair.at.z - stair.width / 2).toBeCloseTo(-0.5, 9)
    expect(widening(doc, base, 'foot', 'left')(1.6, 0.05)).toMatchObject({ stair: { width: 1.6 }, stopped: null })
  })

  it('at the last flight the head stays; 0.6 to 2 m, and no further', () => {
    const doc = house()
    const stair: Stair = { ...base, bends: [quarter(9, 'left')] }
    for (const [asked, width] of [[1.3, 1.3], [9, 2], [0.1, 0.6]]) {
      const next = widening(doc, stair, 'head', 'left')(asked, 0.05)
      expect(next.stair.width).toBe(width)
      expect(next.stopped).toBeNull()
      expectHeadKept(doc, stair, next.stair)
    }
  })

  it('at the first flight it stops where the middle of the foot would leave its platform, and says so', () => {
    // The platform ends 0.1 m to the right of the foot's middle: 0.2 m wider the middle is at its edge.
    const doc = house([], [[0.6, [-1, -2, 1, 0.1]]])
    const stair: Stair = { ...base, base: 0.6 }
    const pulled = widening(doc, stair, 'foot', 'right')
    expect(pulled(1.15, 0.05)).toMatchObject({ stair: { width: 1.15, base: 0.6 }, stopped: null })
    const { stair: last, stopped } = pulled(1.6, 0.05)
    expect(stopped).toBe(STAIR_NO_FOOTING)
    expect(last.at.z).toBeLessThanOrEqual(0.1)
    expect(last.width).toBeGreaterThanOrEqual(1.15)
    expect(widening(doc, stair, 'foot', 'left')(1.6, 0.05)).toMatchObject({ stair: { width: 1.6 }, stopped: null })
  })

  it('a spiral grows round its post', () => {
    const doc = house()
    expect(widening(doc, { ...base, kind: 'spiral' }, 'foot', 'right')(1.2, 0.05).stair).toMatchObject({ width: 1.2, at: { x: 0, z: 0 } })
  })

  it('a stair that does not fit as it stands can be pulled to where it does', () => {
    const doc = house([[-1, 0.4, 6, 0.4]])
    expect(stairProblem(doc, base)).toBe(STAIR_THROUGH_WALL)
    const { stair, stopped } = widening(doc, base, 'foot', 'right')(0.75, 0.05)
    expect(stopped).toBeNull()
    expect(stairProblem(doc, stair)).toBeNull()
  })
})

describe('the climb (rule 30)', () => {
  it('keeps the foot, stops at the floor above and leaves the field out there', () => {
    const doc = house()
    const full = stairClimb(doc, 'ground')
    const low = climbing(doc, base)(2.6, 0.05)
    expect(low.stair).toEqual({ ...base, climb: 2.6 })
    expect(climbing(doc, low.stair)(9, 0.05).stair).toEqual(base)
    // Within a step of the floor above it catches that.
    expect(climbing(doc, low.stair)(full - 0.05, 0.05).stair).toEqual(base)
    expect(climbing(doc, low.stair)(full - 0.05, 0.01).stair.climb).toBeCloseTo(full - 0.05)
  })

  it('catches a platform under its head', () => {
    const doc = house([], [[1.53, [0.8, -2, 9, 2]]])
    expect(climbing(doc, base)(1.55, 0.05).stair.climb).toBe(1.53)
    expect(climbing(house(), base)(1.55, 0.05).stair.climb).toBe(1.55)
  })

  it('4 m with no floor above, a spiral too; and no fewer steps than its landings ask for', () => {
    const doc = house([], [], false)
    expect(climbing(doc, base)(9, 0.05).stair.climb).toBe(4)
    expect(climbing(doc, { ...base, kind: 'spiral' })(2.6, 0.05).stair.climb).toBe(2.6)
    const bent: Stair = { ...base, bends: [quarter(6, 'left'), quarter(5, 'right')] }
    const stopped = climbing(doc, bent)(1, 0.05)
    expect(stopped.stopped).toBe(STAIR_TOO_FEW)
    expect(stairPlan(stopped.stair, stairRise(doc, stopped.stair)).risers).toBe(13)
  })
})

describe('what the label says (rule 31)', () => {
  it('names the shape and its steps', () => {
    const says = (patch: Partial<Stair>) => shapeWords({ ...base, ...patch }, 3.2)
    const all = stairPlan(base, 3.2).risers
    expect(says({})).toBe(`Straight · ${all} steps`)
    expect(says({ bends: [quarter(9, 'left')] })).toBe(`Quarter turn · 9 + ${all - 9} steps`)
    expect(says({ kind: 'u', split: 8 })).toBe(`Half turn · 8 + ${all - 8} steps`)
    expect(says({ bends: [quarter(5, 'left'), half(6, 'left')] })).toBe(`2 landings · 5 + 6 + ${all - 11} steps`)
    expect(shapeName({ ...base, kind: 'spiral' }, 3.2)).toBe('Spiral')
  })
})
