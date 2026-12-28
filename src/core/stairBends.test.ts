// v55 (SPEC v55 rules 1 to 6 and 9): stairs of any number of landings: their flights and landings, their one outline, how they
// follow a change of steps, and the head that stays where it was.
import { describe, expect, it } from 'vitest'
import { STAIR_WELL } from './constants'
import { DEFAULT_FINISH } from './finishes'
import { signedArea } from './geometry'
import { outlineOf } from './stairOutline'
import { keepHead, stairArrival, stairBends, stairDirection, stairFootprint, stairKind, stairPlan, withBends, type StairLocal } from './stairs'
import type { Stair, StairBend } from './types'

const CLIMB = 3.2 // 18 steps, of 0.28 m
const left = (steps: number): StairBend => ({ steps, turn: 'left' })
const right = (steps: number): StairBend => ({ steps, turn: 'right' })
const half = (bend: StairBend): StairBend => ({ ...bend, half: true })
const close = (bend: StairBend): StairBend => ({ ...bend, half: true, close: true })
const stair = (patch: Partial<Stair> = {}): Stair => ({ id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), ...patch })
const planOf = (bends: StairBend[], patch: Partial<Stair> = {}, climb = CLIMB) => stairPlan({ ...stair({ bends, ...patch }) , going: patch.going }, climb)
const area = (outline: StairLocal[]) => signedArea(outline.map(({ f, s }) => ({ x: f, z: s })))

/** One ring: no corner twice, none in line with its neighbours, wound as a straight stair's. */
function expectRing(outline: StairLocal[]) {
  expect(new Set(outline.map(({ f, s }) => `${f.toFixed(6)},${s.toFixed(6)}`)).size).toBe(outline.length)
  outline.forEach((p, i) => {
    const [before, after] = [outline.at(i - 1)!, outline[(i + 1) % outline.length]]
    expect(Math.abs((p.f - before.f) * (after.s - p.s) - (p.s - before.s) * (after.f - p.f))).toBeGreaterThan(1e-9)
  })
  expect(Math.sign(area(outline))).toBe(Math.sign(area(planOf([]).outline)))
}

describe('the flights and landings (rules 1 to 3)', () => {
  it('no landings: a straight stair, as one without the list', () => {
    expect(planOf([])).toEqual(stairPlan(stair({ going: undefined }) as Stair & { going: undefined }, CLIMB))
  })

  it('a quarter turn has a square landing, and the next flight leaves it the way the stair turns', () => {
    const { flights, landings } = planOf([right(6), left(5)])
    expect(flights.map(({ risers }) => risers)).toEqual([6, 5, 7])
    expect(flights.map(({ along }) => along)).toEqual([
      { f: 1, s: 0 },
      { f: 0, s: 1 },
      { f: 1, s: 0 },
    ])
    for (const { from, to, half: round } of landings) {
      expect(Math.abs(to.f - from.f)).toBeCloseTo(1)
      expect(Math.abs(to.s - from.s)).toBeCloseTo(1)
      expect(round).toBe(false)
    }
    expect(landings.map(({ top }) => top)).toEqual([6 * (CLIMB / 18), 11 * (CLIMB / 18)])
    expect(flights.at(-1)!.top).toBe(CLIMB)
  })

  it('a half turn comes back beside itself, STAIR_WELL apart, or with nothing between when close', () => {
    for (const [bend, gap] of [[half(right(9)), STAIR_WELL], [close(right(9)), 0]] as const) {
      const { flights, landings } = planOf([bend])
      expect(flights[1].along).toEqual({ f: -1, s: 0 })
      expect(flights[1].at.s).toBeCloseTo(1 + gap)
      expect(Math.abs(landings[0].to.f - landings[0].from.f)).toBeCloseTo(1)
      expect(Math.abs(landings[0].to.s - landings[0].from.s)).toBeCloseTo(2 + gap)
    }
  })

  it('an L or U written as bends has the same flights, landing and ground as it had', () => {
    for (const kind of ['l', 'u'] as const) {
      for (const turn of ['left', 'right'] as const) {
        const old = stair({ kind, turn, split: 7 })
        const bends = stairBends({ ...old, going: undefined }, CLIMB)
        expect(bends).toEqual([kind === 'u' ? close({ steps: 7, turn }) : { steps: 7, turn }])
        const [was, is] = [old, withBends(old, bends)].map((one) => stairPlan({ ...one, going: undefined }, CLIMB))
        expect([is.kind, is.flights, is.landings]).toEqual([was.kind, was.flights, was.landings])
        expect(area(is.outline)).toBeCloseTo(area(was.outline))
        expectRing(is.outline)
      }
    }
  })

  it('withBends takes the kind, turn and split away, but a spiral keeps them, and its landings for later', () => {
    const next = withBends(stair({ kind: 'u', turn: 'right', split: 5 }), [left(4)])
    expect(['kind', 'turn', 'split'].some((key) => key in next)).toBe(false)
    const spiral = withBends(stair({ kind: 'spiral', turn: 'right' }), [left(4)])
    expect(spiral).toMatchObject({ kind: 'spiral', turn: 'right', bends: [left(4)] })
    expect(stairPlan({ ...spiral, going: undefined }, CLIMB)).toEqual(stairPlan({ ...stair({ kind: 'spiral', turn: 'right' }), going: undefined }, CLIMB))
    expect([[], [left(4)], [half(left(4)), left(3)]].map((bends) => stairKind({ bends }))).toEqual(['straight', 'l', 'u'])
  })
})

describe('a change of steps (rule 4)', () => {
  const stepsAt = (bends: StairBend[], climb: number) => planOf(bends, {}, climb).flights.map(({ risers }) => risers)

  it('the last flight takes the difference, then the flights below give up steps, the uppermost first', () => {
    const bends = [right(6), right(5), left(4)]
    expect(stepsAt(bends, 3.2)).toEqual([6, 5, 4, 3])
    expect(planOf(bends, {}, 3.2).tooFew).toBe(false)
    // 16, 14 and 12 steps.
    expect(stepsAt(bends, 2.85)).toEqual([6, 5, 3, 2])
    expect(stepsAt(bends, 2.5)).toEqual([6, 4, 2, 2])
    expect(stepsAt(bends, 2.15)).toEqual([6, 2, 2, 2])
    expect(planOf(bends, {}, 2.15).tooFew).toBe(true)
  })

  it('where 2 steps a flight are too many the uppermost landings are left out', () => {
    const bends = [right(6), right(5), left(4)]
    const plan = planOf(bends, {}, 1)
    expect(plan.risers).toBe(6)
    expect(plan.flights.map(({ risers }) => risers)).toEqual([2, 2, 2])
    expect(plan.landings).toHaveLength(2)
    expect(planOf(bends, {}, 0.36)).toMatchObject({ risers: 2, landings: [], tooFew: true })
  })

  it('holds every step, climbs to the top and keeps one ring at any climb, width and going, up to 8 landings', () => {
    const eight = [right(2), half(left(2)), right(2), left(2), half(right(3)), left(2), left(9), half(left(40))]
    for (const climb of [0.15, 0.36, 0.4, 1, 2.7, 3.2, 6]) {
      for (const width of [0.6, 1, 2]) {
        for (const going of [undefined, 0.23, 0.3]) {
          for (let count = 0; count <= eight.length; count++) {
            const plan = planOf(eight.slice(0, count), { width, going }, climb)
            expect(plan.flights.reduce((sum, { risers }) => sum + risers, 0)).toBe(plan.risers)
            expect(plan.flights.at(-1)!.top).toBe(climb)
            expect(plan.flights).toHaveLength(plan.landings.length + 1)
            if (plan.risers > 1) expectRing(plan.outline)
          }
        }
      }
    }
  })
})

describe('the outline (rules 5 and 6)', () => {
  it('takes in the well of a half turn and the floor closed in by four quarter turns', () => {
    // 9 and 9 steps back beside themselves: one box, but for the landing's depth.
    expect(planOf([half(right(9))]).outline).toHaveLength(4)
    // Four flights of 5 steps round a court of 1.12 m a side; with one step less in the last the court is open at a corner.
    const court = { f: 0.56, s: 1.06 }
    const [round, short] = [3.56, 3.38].map((climb) => planOf([right(5), right(5), right(5)], {}, climb))
    expect([round, short].map(({ risers }) => risers)).toEqual([20, 19])
    expect(contains(round.outline, court)).toBe(true)
    expectRing(round.outline)
    expect(contains(short.outline, court)).toBe(false)
  })

  it('leaves out floor at least 0.6 m wide between two flights, and takes in less', () => {
    const between = (steps: number) => {
      const { outline, landings } = planOf([right(5), right(steps)])
      // A point beside the first flight, half way between it and the last.
      const [first, second] = [landings[0].to.s, landings[1].from.s]
      const gap = { f: landings[0].from.f - 0.2, s: (first + second) / 2 }
      return { gap: (steps - 1) * 0.28, inside: contains(outline, gap) }
    }
    expect(between(3)).toEqual({ gap: 0.56, inside: true })
    expect(between(4).inside).toBe(false)
  })

  it('parts that meet only at a corner stay one ring, from there too', () => {
    const corner = { f: 1, s: 1 }
    const boxes = [[{ f: 0, s: 0 }, corner], [corner, { f: 2, s: 2 }]] as const
    for (const start of [corner, { f: 0, s: 1 }]) expect(area(outlineOf(boxes, start))).toBeCloseTo(-2)
  })

  it('the arrival is the front edge of the last step, and lies on the outline', () => {
    const { arrival, outline, flights } = planOf([right(5), left(4)])
    const [[a, b]] = arrival
    expect(Math.hypot(a.f - b.f, a.s - b.s)).toBeCloseTo(1)
    const last = flights.at(-1)!
    expect((a.f + b.f) / 2).toBeCloseTo(last.at.f + last.along.f * (last.risers - 1) * 0.28)
    const on = (p: StairLocal) => outline.some((q, i) => {
      const r = outline[(i + 1) % outline.length]
      return Math.abs(Math.hypot(p.f - q.f, p.s - q.s) + Math.hypot(p.f - r.f, p.s - r.s) - Math.hypot(q.f - r.f, q.s - r.s)) < 1e-9
    })
    expect(on(a) && on(b)).toBe(true)
  })
})

/** Whether a point lies inside a ring (even-odd). */
function contains(ring: StairLocal[], p: StairLocal): boolean {
  return ring.reduce((inside, a, i) => {
    const b = ring[(i + 1) % ring.length]
    return a.s > p.s !== b.s > p.s && p.f < a.f + ((b.f - a.f) * (p.s - a.s)) / (b.s - a.s) ? !inside : inside
  }, false)
}

describe('keepHead (rule 9)', () => {
  const headOf = (one: Stair, climb: number) => {
    const [[a, b]] = stairArrival({ ...one, going: one.going }, climb)
    const { along } = stairPlan({ ...one, going: one.going }, climb).flights.at(-1)!
    const way = [{ f: 1, s: 0 }, { f: 0, s: 1 }, { f: -1, s: 0 }, { f: 0, s: -1 }].findIndex((w) => w.f === along.f && w.s === along.s)
    return { at: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, faces: stairDirection(((one.dir + way) % 4) as Stair['dir']) }
  }

  it('the head stays to a millionth of a metre, whatever the shape before and after', () => {
    const shapes = [stair(), stair({ kind: 'l' }), stair({ kind: 'u', turn: 'right' }), stair({ bends: [half(left(4)), right(5)] }), stair({ bends: [left(3), left(5), right(4)], width: 0.75 })]
    for (const from of shapes) {
      for (const dir of [0, 1, 2, 3] as const) {
        for (const to of shapes) {
          const before = { ...from, dir, at: { x: 1.234567, z: -2.5 } }
          const after = keepHead(before, { ...to, dir: 2 }, CLIMB)
          const [was, is] = [headOf(before, CLIMB), headOf(after, CLIMB)]
          expect(Math.abs(is.at.x - was.at.x)).toBeLessThan(1.1e-6)
          expect(Math.abs(is.at.z - was.at.z)).toBeLessThan(1.1e-6)
          expect([is.faces.x, is.faces.z]).toEqual([was.faces.x, was.faces.z])
        }
      }
    }
  })

  it('leaves a spiral alone, and a stair that has not changed where it is', () => {
    const spiral = stair({ kind: 'spiral', at: { x: 3, z: 3 } })
    expect(keepHead(stair(), spiral, CLIMB)).toBe(spiral)
    expect(keepHead(spiral, stair(), CLIMB)).toEqual(stair())
    expect(keepHead(stair({ kind: 'l' }), stair({ kind: 'l' }), CLIMB)).toEqual(stair({ kind: 'l' }))
    expect(stairFootprint({ ...stair(), going: undefined }, CLIMB)).toHaveLength(4)
  })
})
