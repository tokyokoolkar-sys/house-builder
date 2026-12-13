// v25 (SPEC V20-V22, V16): a stair's going sets its treads and risers, and the underside of each part.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelIndex, stairRise } from '../../core/levels'
import { useHouse } from '../../core/store'
import { stairFootprint, stairMaxRise, stairPlan, stairRisers, type StairLocal } from '../../core/stairs'
import type { Stair, StairKind, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { referenceHouses } from '../../dev/referenceHouses'
import { flightRails, stairRails } from './handrails'
import { flightProfile, flightTreads, stairUndersides, stringerProfile, treadSpans } from './stairGeometry'
import { editStairGoing } from './stairEdit'
import { STAIR_REFUSED, fitAt } from './stairRules'
import { newStairShape } from './stairSettings'

const stair = (patch: Partial<Stair> = {}): Stair => ({
  id: 's',
  levelId: 'ground',
  at: { x: 0, z: 0 },
  dir: 0,
  width: 0.9,
  finish: DEFAULT_FINISH.stair(),
  ...patch,
})

/** The plan's box, f by s, in metres to the centimetre. */
function box(outline: StairLocal[]): [number, number] {
  const span = (values: number[]) => Number((Math.max(...values) - Math.min(...values)).toFixed(2))
  return [span(outline.map((p) => p.f)), span(outline.map((p) => p.s))]
}

describe('risers by going (SPEC V20)', () => {
  it('keeps today’s numbers with no going: a U at 3.5 m, 0.9 m wide, has 20 risers in 3.42 x 1.80', () => {
    const plan = stairPlan(stair({ kind: 'u' }), 3.5)
    expect(plan.risers).toBe(20)
    expect(plan.going).toBe(0.28)
    expect(plan.flights.map((f) => f.going)).toEqual([0.28, 0.28])
    expect(box(plan.outline)).toEqual([3.42, 1.8])
  })

  it.each([
    [0.23, 0.205, 18],
    [0.24, 0.2, 18],
    [0.26, 0.19, 19],
    [0.28, 0.18, 20],
    [0.3, 0.17, Math.ceil(3.5 / 0.17)],
  ])('going %d: steps up to %d m, %d risers at 3.5 m', (going, maxRise, risers) => {
    expect(stairMaxRise(going)).toBe(maxRise)
    expect(stairRisers(3.5, going)).toBe(risers)
    expect(stairPlan(stair({ going }), 3.5).risers).toBe(risers)
  })

  it('a U at going 0.23, 0.9 m wide, 3.5 m: 18 risers split 9, a 2.74 x 1.80 box (SPEC V24)', () => {
    const plan = stairPlan(stair({ kind: 'u', going: 0.23 }), 3.5)
    expect(plan.risers).toBe(18)
    expect(plan.rise).toBeCloseTo(3.5 / 18, 12)
    expect(plan.flights.map((f) => f.risers)).toEqual([9, 9])
    expect(box(plan.outline)).toEqual([2.74, 1.8])
    expect(box(stairPlan(stair({ kind: 'u', going: 0.23, width: 0.6 }), 3.5).outline)[0]).toBe(2.44)
    expect(box(stairPlan(stair({ going: 0.23 }), 3.5).outline)[0]).toBe(3.91)
  })

  it('the box SPEC V24 gives at 0.24, 0.25 and 0.26', () => {
    const length = (going: number) => box(stairPlan(stair({ kind: 'u', going }), 3.5).outline)[0]
    expect(length(0.24)).toBe(2.82)
    expect(length(0.25)).toBe(2.9)
    expect(stairRisers(3.5, 0.26)).toBe(19)
    expect(length(0.26)).toBe(3.24)
  })

  it('a spiral ignores its going (SPEC V22): the same plan as with none', () => {
    for (const kind of ['spiral'] as StairKind[]) {
      const plain = stairPlan(stair({ kind, turn: 'right' }), 3.2)
      const set = stairPlan(stair({ kind, turn: 'right', going: 0.23 }), 3.2)
      expect(set).toEqual(plain)
      expect(set.risers).toBe(stairRisers(3.2))
    }
  })
})

describe('everything along a flight follows its going (SPEC V21)', () => {
  const plan = stairPlan(stair({ going: 0.23, handrail: 'both' }), 3.5)
  const flight = plan.flights[0]

  it('treads, walker treads and treadSpans step by 0.23', () => {
    const spans = flightTreads(flight)
    expect(spans).toHaveLength(17)
    spans.forEach((span, k) => {
      expect(span.from).toBeCloseTo(k * 0.23, 12)
      expect(span.to - span.from).toBeCloseTo(0.23, 12)
      expect(span.top).toBeCloseTo(((k + 1) * 3.5) / 18, 12)
    })
    expect(treadSpans(3.5, 0.23)).toEqual(spans)
  })

  it('the stringer’s top edge runs through every nosing, 0.23 apart', () => {
    const [, , under, head, nose] = flightProfile(flight.risers, 3.5, flight.going)
    expect(head.along).toBeCloseTo(17 * 0.23, 12)
    expect(under.along).toBeCloseTo(17 * 0.23, 12)
    const slope = (head.up - nose.up) / (head.along - nose.along)
    expect(slope).toBeCloseTo(3.5 / 18 / 0.23, 12)
    for (const tread of flightTreads(flight)) expect(nose.up + slope * tread.from).toBeCloseTo(tread.top, 9)
    expect(stringerProfile(3.5, 0.23)).toEqual(flightProfile(flight.risers, 3.5, flight.going))
  })

  it('handrails run from the first nosing to the last, 17 x 0.23 along', () => {
    const [left] = flightRails(flight, 0.9, ['left'])
    expect(left.from.x).toBe(0)
    expect(left.to.x).toBeCloseTo(17 * 0.23, 12)
    const [rail] = stairRails(stair({ going: 0.23, handrail: 'left' }), plan)
    expect(rail.points.map((p) => Number(p.f.toFixed(6)))).toEqual([0, Number((17 * 0.23).toFixed(6))])
  })
})

describe('fitAt with a going', () => {
  // A wall beside the stair's right side, from 3.5 m along: today's 3 m stair (4.48 m) runs past its start, a 0.23
  // going's (14 x 0.23 = 3.22 m) stops short of it.
  const wall: Wall = {
    id: 'w',
    levelId: 'ground',
    a: { x: 3.5, z: 0.65 },
    b: { x: 8, z: 0.65 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  const doc = emptyDoc()
  doc.walls.w = wall

  it('fits along the first flight as long as the going makes it', () => {
    expect(fitAt(doc, 'ground', { x: 0, z: 0 }, 0, 1, 0.3, false, {})).not.toBeNull()
    expect(fitAt(doc, 'ground', { x: 0, z: 0 }, 0, 1, 0.3, false, { going: 0.23 })).toBeNull()
  })
})

describe('stairUndersides (SPEC V16)', () => {
  const ogh = referenceHouses()['optical-glass']
  const ground = Object.values(ogh.stairs).find((s) => levelIndex(ogh, s.levelId) === 0)!

  it('the Optical Glass House ground U: the landing 1.51 m up, the first flight from 0 to 1.455', () => {
    expect(ground).toMatchObject({ kind: 'u', width: 0.9 })
    expect(ground.going).toBeUndefined()
    const rise = stairRise(ogh, ground)
    expect(rise).toBeCloseTo(3.5, 9)
    const plan = stairPlan(ground, rise)
    const parts = stairUndersides(plan)
    expect(parts.map((p) => p.part)).toEqual(['flight', 'flight', 'landing'])
    const landing = parts[2]
    expect(landing.height({ f: 0, s: 0 })).toBeCloseTo(1.51, 9)
    expect(landing.ring).toHaveLength(4)

    const first = parts[0]
    const along = (a: number, s = 0) => first.height({ f: a, s })
    expect(along(0)).toBe(0)
    expect(along(0.19)).toBe(0)
    expect(along(0.2)).toBeGreaterThan(0)
    expect(along(0.2)).toBeLessThan(0.01)
    // Where it leaves the floor: drop - rise = slope * along.
    const slope = 0.175 / 0.28
    const leaves = (0.25 * Math.hypot(1, slope) - 0.175) / slope
    expect(leaves).toBeCloseTo(0.19, 2)
    expect(along(leaves + 1e-6)).toBeCloseTo(0, 5)
    expect(along(2.52)).toBeCloseTo(1.455, 3)
    // The same across the full width.
    expect(along(2.52, 0.45)).toBeCloseTo(along(2.52), 12)
    expect(box(first.ring)).toEqual([2.52, 0.9])
  })

  it('the second flight rises from the landing, and a straight stair has one part', () => {
    const plan = stairPlan(ground, stairRise(ogh, ground))
    const second = stairUndersides(plan)[1]
    const flight = plan.flights[1]
    const at = (a: number) => ({ f: flight.at.f + flight.along.f * a, s: flight.at.s + flight.along.s * a })
    expect(second.height(at(0))).toBeCloseTo(flight.bottom, 12)
    expect(second.height(at(0.46))).toBeCloseTo(flight.bottom + 0.46 * (0.175 / 0.28) + 0.175 - 0.25 * Math.hypot(1, 0.175 / 0.28), 9)
    expect(stairUndersides(stairPlan(stair(), 3))).toHaveLength(1)
    expect(stairUndersides(stairPlan(stair({ kind: 'spiral' }), 3))).toEqual([])
  })

  it('follows the going: at 0.23 the slope is the rise over 0.23', () => {
    const plan = stairPlan(stair({ going: 0.23 }), 3.5)
    const [flight] = stairUndersides(plan)
    const slope = 3.5 / 18 / 0.23
    const drop = 0.25 * Math.hypot(1, slope)
    expect(flight.height({ f: 2, s: 0 })).toBeCloseTo(2 * slope + 3.5 / 18 - drop, 12)
    expect(box(flight.ring)).toEqual([3.91, 0.9])
  })
})

describe('the going on a new stair and the card', () => {
  it('a new stair takes the tool’s going unless it is 0.28 or a spiral', () => {
    const base = { width: 1, turn: 'left' as const }
    expect(newStairShape({ ...base, kind: 'u', going: 0.23 }).going).toBe(0.23)
    expect('going' in newStairShape({ ...base, kind: 'u', going: 0.28 })).toBe(false)
    expect('going' in newStairShape({ ...base, kind: 'spiral', going: 0.23 })).toBe(false)
    expect('going' in newStairShape({ ...base, kind: 'straight' })).toBe(false)
  })

  beforeEach(() => {
    useUI.setState({ toasts: [] })
    const doc = emptyDoc()
    doc.stairs.s = stair({ at: { x: -5, z: 5 }, dir: 1 })
    useHouse.getState().load(doc)
  })
  const saved = () => useHouse.getState().doc.stairs.s

  it('editStairGoing stores a going in one commit, and 0.28 deletes the field', () => {
    editStairGoing('s', 0.23)
    expect(saved().going).toBe(0.23)
    expect(useHouse.getState().past.map((e) => e.label)).toEqual(['Edit stair'])
    editStairGoing('s', 0.28)
    expect('going' in saved()).toBe(false)
    expect(useHouse.getState().past).toHaveLength(2)
    editStairGoing('s', 0.1)
    expect(saved().going).toBe(0.23)
  })

  it('is refused when the new outline cannot stand', () => {
    useHouse.getState().commit('Wall', (draft) => {
      // Across the climb, 4 m up: a 0.28 going's 4.48 m run reaches it, a 0.23 going's 3.22 m does not.
      draft.walls.w = { id: 'w', levelId: 'ground', a: { x: -7, z: 9 }, b: { x: -3, z: 9 }, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }
    })
    editStairGoing('s', 0.23)
    expect(saved().going).toBe(0.23)
    editStairGoing('s', 0.28)
    expect(saved().going).toBe(0.23)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual([STAIR_REFUSED])
  })
})

describe('reference houses', () => {
  it('have no stair with a going, so the snapshot covers them', () => {
    for (const doc of Object.values(referenceHouses())) for (const s of Object.values(doc.stairs)) expect(s.going).toBeUndefined()
  })

  it('a footprint follows the going', () => {
    const now = stairFootprint(stair({ going: 0.23 }), 3.5)
    expect(Math.max(...now.map((p) => p.x))).toBeCloseTo(17 * 0.23, 12)
  })
})
