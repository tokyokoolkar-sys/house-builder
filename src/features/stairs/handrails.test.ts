import { describe, expect, it } from 'vitest'
import { HANDRAIL_HEIGHT } from '../../core/constants'
import { stairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { flightRails, handrailSides, SPIRAL_SAMPLE, stairRails } from './handrails'
import { flightTreads } from './stairGeometry'

const stair: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 0.9, finish: { kind: 'wood', color: 'chalk' } }
const flight = stairPlan(stair, 2.7).flights[0]

describe('handrailSides', () => {
  it('is none, left, right or both, and none for a stair with no handrail', () => {
    expect(handrailSides(undefined)).toEqual([])
    expect(handrailSides('left')).toEqual(['left'])
    expect(handrailSides('both')).toEqual(['left', 'right'])
  })
})

describe('flightRails', () => {
  it('runs one rail each side, HANDRAIL_HEIGHT over the nosings, from the foot to the head', () => {
    const [left, right] = flightRails(flight, stair.width, ['left', 'right'])
    const spans = flightTreads(flight)
    expect(left.side).toBe('left')
    expect(left.from.x).toBeCloseTo(spans[0].from)
    expect(left.to.x).toBeCloseTo(spans.at(-1)!.to)
    expect(left.from.y).toBeCloseTo(spans[0].top + HANDRAIL_HEIGHT)
    expect(left.to.y).toBeCloseTo(spans.at(-1)!.top + HANDRAIL_HEIGHT)
    // The climber's left is -z, the right is +z, each over its stringer.
    expect(left.from.z).toBeLessThan(0)
    expect(right.from.z).toBeGreaterThan(0)
    expect(right.from.z).toBeCloseTo(-left.from.z)
  })

  it('puts a post at each end, standing on the nosing', () => {
    const [rail] = flightRails(flight, stair.width, ['right'])
    expect(rail.posts).toHaveLength(2)
    expect(rail.posts[0].y).toBeCloseTo(flightTreads(flight)[0].top)
    expect(rail.posts[1].x).toBeCloseTo(flightTreads(flight).at(-1)!.to)
  })

  it('draws nothing with no side asked for', () => {
    expect(flightRails(flight, stair.width, [])).toEqual([])
  })
})

describe('stairRails: the whole stair, landings and spirals (SPEC v15 rule 10)', () => {
  const base = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0 as const, width: 0.9, finish: { kind: 'wood' as const, color: 'chalk' as const } }
  const plan = (kind: 'straight' | 'l' | 'u' | 'spiral') => stairPlan({ ...base, kind, turn: 'left', split: 4 }, 2.7)

  it('a straight stair is one rail a side, from foot to head', () => {
    const rails = stairRails({ width: 0.9, handrail: 'both' }, plan('straight'))
    expect(rails.map((r) => r.side)).toEqual(['left', 'right'])
    expect(rails.every((r) => r.points.length === 2)).toBe(true)
  })

  it('an L or U carries each rail across its landing, so it is one polyline through every flight', () => {
    for (const kind of ['l', 'u'] as const) {
      const p = plan(kind)
      expect(p.flights).toHaveLength(2)
      const [left] = stairRails({ width: 0.9, handrail: 'left' }, p)
      expect(left.points).toHaveLength(4)
      // The connector runs from the first flight's head to the next flight's foot, on the landing.
      const head = left.points[1]
      const next = left.points[2]
      expect(Math.hypot(next.f - head.f, next.s - head.s)).toBeGreaterThan(0)
      // The rail climbs: the next flight's foot is at or above the rail's head, as the treads are.
      expect(next.y).toBeGreaterThanOrEqual(head.y - 1e-9)
    }
  })

  it('a spiral follows its outer edge, sampled finely, and "both" adds the inner rail round the post', () => {
    const p = plan('spiral')
    const outer = stairRails({ width: 0.9, handrail: 'right' }, p)
    expect(outer.map((r) => r.side)).toEqual(['outer'])
    const { radius, post } = p.spiral!
    for (const point of outer[0].points) expect(Math.hypot(point.f, point.s)).toBeCloseTo(radius - 0.025, 6)
    // Each step round is at most SPIRAL_SAMPLE, taken the short way round (the angle wraps at pi).
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    const gaps = outer[0].points.slice(1).map((q, i) => wrap(Math.atan2(q.s, q.f) - Math.atan2(outer[0].points[i].s, outer[0].points[i].f)))
    for (const gap of gaps) expect(Math.abs(gap)).toBeLessThanOrEqual(SPIRAL_SAMPLE + 1e-6)
    const both = stairRails({ width: 0.9, handrail: 'both' }, p)
    expect(both.map((r) => r.side)).toEqual(['outer', 'inner'])
    for (const point of both[1].points) expect(Math.hypot(point.f, point.s)).toBeCloseTo(post + 0.025, 6)
  })

  it('draws nothing with no handrail', () => {
    expect(stairRails({ width: 0.9, handrail: undefined }, plan('l'))).toEqual([])
  })
})
