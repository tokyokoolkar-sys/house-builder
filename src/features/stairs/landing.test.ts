import { DEFAULT_FINISH } from '../../core/finishes'
import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { stairHoles } from '../floors/slab'
import { referenceHouses } from '../../dev/referenceHouses'
import { stairRuns } from '../voids/railing'
import type { HouseDoc, Stair } from '../../core/types'
import { stairRise } from '../../core/levels'
import { landingClimb, platformsAt, reachesAbove, standingRise, withStanding } from './landing'
import { stairProblem } from './stairRules'

const finish = DEFAULT_FINISH.stair()
const split = (): HouseDoc => referenceHouses()['split-house']

/** A stair on the ground of the split house, starting at (x, z) and climbing dir. */
const stairAt = (x: number, z: number, dir: Stair['dir'], width = 0.6): Stair => ({
  id: 'probe',
  levelId: GROUND_LEVEL_ID,
  at: { x, z },
  dir,
  width,
  finish,
  railing: true,
})

describe('platformsAt', () => {
  it('finds the platform under a point, and not a sunken floor or a flat one', () => {
    const doc = split()
    // The 0.45 platform is at x -5.5..-2.5, z 1.5..3.5; the lounge (-0.4) at z -3.5..0 is not a platform.
    expect(platformsAt(doc, GROUND_LEVEL_ID, { x: -4, z: 2 }).map((f) => f.height)).toEqual([0.45])
    expect(platformsAt(doc, GROUND_LEVEL_ID, { x: -4, z: -1 })).toEqual([])
  })
})

describe('a stair on the platform and the lounge (v13 rules 10 and 17)', () => {
  it('a stair on the 0.45 platform starts there and climbs the 1.05 m to the wing', () => {
    const doc = split()
    // Foot on the platform, climbing +x; its head stays on the platform's level, so no climb is set.
    const stair = withStanding(doc, stairAt(-5.2, 2, 0))
    expect(stair.base).toBe(0.45)
    expect(stair.climb).toBeUndefined()
    expect(stairRise(doc, stair)).toBe(1.05)
    expect(reachesAbove(doc, stair)).toBe(true)
    expect(stairProblem(doc, stair)).toBeNull()
  })

  it('a stair whose head lands on the platform climbs 0.45 m (3 risers) and cuts no hole', () => {
    const doc = split()
    // Foot on the ground by the lounge, climbing +z: its head (about 2.24 m on) lands on the platform.
    const stair = withStanding(doc, stairAt(-4, -0.5, 1, 0.9))
    expect(stair.base).toBeUndefined()
    expect(stair.climb).toBe(0.45)
    expect(stairRise(doc, stair)).toBe(0.45)
    expect(reachesAbove(doc, stair)).toBe(false)
    // Alone in the house, so the split house's own stair does not take the hole.
    doc.stairs = { probe: { ...stair, id: 'probe' } }
    expect(stairHoles(doc, doc.levels[1].id)).toEqual([])
  })

  it('a head that lands on no platform sets no climb', () => {
    const doc = split()
    // Its head (x -1.76, z -3.2) lands off every platform, sunken floors included: no climb is set.
    const stair = withStanding(doc, stairAt(-4, -3.2, 0, 0.6))
    expect(stair.climb).toBeUndefined()
  })

  it('landingClimb is undefined when no platform is above the stair bottom under its head', () => {
    const doc = split()
    expect(landingClimb(doc, stairAt(-2.6, -1.2, 0, 0.9))).toBeUndefined()
  })

  it('a stair on the ground with no climb stored climbs 1.5 m to the wing and cuts its hole there', () => {
    const doc = split()
    const stair = doc.stairs[Object.keys(doc.stairs)[0]]
    expect(stair.climb).toBeUndefined()
    expect(stairRise(doc, stair)).toBe(1.5)
    expect(reachesAbove(doc, stair)).toBe(true)
    expect(stairHoles(doc, doc.levels[1].id)).toHaveLength(1)
  })

  it('a stair that ends short of the floor above cuts no hole and has no railing', () => {
    const doc = split()
    const stair = withStanding(doc, stairAt(-4, -0.5, 1, 0.9))
    doc.stairs.short = { ...stair, id: 'short', railing: true }
    expect(stairRuns(doc, doc.stairs.short)).toEqual([])
    expect(stairHoles(doc, doc.levels[1].id)).toHaveLength(1)
  })

  it('standingRise is the rise a placed stair would have, from its platform foot', () => {
    expect(standingRise(split(), stairAt(-5.2, 2, 0))).toBe(1.05)
  })
})
