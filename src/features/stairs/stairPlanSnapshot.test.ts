// Every stair keeps exactly the plan it had before v25 gave stairs a going (SPEC V20): a stair with no going is
// worked out by today's code, so its flights, landing, outline and footprint stay the same, number for number.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairRise } from '../../core/levels'
import { stairArrival, stairFootprint, stairPlan, type StairPlan } from '../../core/stairs'
import type { Stair, StairKind } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { STAIR_PLANS_BEFORE_V25 } from './stairPlanSnapshot.data'

/** The fields a plan had before v25, so a field added later does not count as a change to the old ones. */
function before(plan: StairPlan) {
  return {
    kind: plan.kind,
    risers: plan.risers,
    rise: plan.rise,
    flights: plan.flights.map(({ at, along, risers, bottom, top }) => ({ at, along, risers, bottom, top })),
    // v55: a list; the one landing an L or U has, or none.
    landing: plan.landings.length > 0 ? { from: plan.landings[0].from, to: plan.landings[0].to, top: plan.landings[0].top } : null,
    spiral: plan.spiral && { post: plan.spiral.post, radius: plan.spiral.radius, treads: plan.spiral.treads },
    outline: plan.outline,
    arrival: plan.arrival,
  }
}

const KINDS: StairKind[] = ['straight', 'l', 'u', 'spiral']
const RISES = [2.6, 3, 3.2, 3.5]
const WIDTHS = [0.6, 0.9, 1]
const TURNS = ['left', 'right'] as const

/** Every kind, rise, width and turn, and every stair of every reference house, as plans, footprints and arrivals. */
export function stairPlansNow(): Record<string, unknown> {
  const now: Record<string, unknown> = {}
  const take = (key: string, stair: Stair, height: number) => {
    now[key] = {
      plan: before(stairPlan(stair, height)),
      footprint: stairFootprint(stair, height),
      arrival: stairArrival(stair, height),
    }
  }
  for (const kind of KINDS)
    for (const height of RISES)
      for (const width of WIDTHS)
        for (const turn of TURNS) {
          const stair: Stair = { id: 's', levelId: 'ground', at: { x: 1.5, z: -2 }, dir: 1, width, finish: DEFAULT_FINISH.stair(), kind, turn }
          take(`${kind}/${height}/${width}/${turn}`, stair, height)
        }
  for (const [name, doc] of Object.entries(referenceHouses()))
    for (const stair of Object.values(doc.stairs)) take(`${name}/${stair.id}`, stair, stairRise(doc, stair))
  // Through JSON, as the snapshot was taken: -0 reads as 0 there.
  return JSON.parse(JSON.stringify(now))
}

describe('stair plans before v25', () => {
  it('are the same for every kind, size and reference stair with no going', () => {
    const now = stairPlansNow()
    expect(Object.keys(now).length).toBeGreaterThan(96)
    expect(now).toEqual(STAIR_PLANS_BEFORE_V25)
  })
})
