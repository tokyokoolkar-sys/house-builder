import { describe, expect, it } from 'vitest'
import { HANDRAIL_HEIGHT } from '../../core/constants'
import { stairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { flightRails, handrailSides } from './handrails'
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
