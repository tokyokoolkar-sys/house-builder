// v16: which shaped openings the walker goes through (SPEC v16 rule 8).
import { describe, expect, it } from 'vitest'
import { STEP_UP, WALKER_HEIGHT } from '../../core/constants'
import type { HouseDoc, OpeningSpec } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { pointAt } from '../../features/walls/arc'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** The cottage with its front door (into the big room, at x = -1.5 on z = 3) changed. */
function cottage(patch: Partial<OpeningSpec>): HouseDoc {
  const doc = structuredClone(referenceHouses().cottage)
  const door = Object.values(doc.openings).find((o) => {
    const at = pointAt(doc.walls[o.wallId], o.offset)
    return o.fill === 'door' && Math.abs(at.x + 1.5) < 1e-6 && Math.abs(at.z - 3) < 1e-6
  })!
  Object.assign(door, patch)
  return doc
}

/** Where the walker ends after walking out of the big room towards the front door for five seconds. */
function walkOut(doc: HouseDoc): number {
  const world = walkWorld(doc)
  const start = standAt(world, { x: -1.5, z: 0 }, STEP_UP)!
  // yaw 0 looks towards -z, so a half turn walks towards +z.
  let state: WalkState = { ...start, yaw: Math.PI }
  for (let i = 0; i < 300; i++) state = walkStep(world, state, { ...still, forward: true }, 1 / 60)
  return state.position.z
}

describe('the walker at a shaped doorway', () => {
  it('walks out through the cottage door as it is', () => {
    expect(walkOut(cottage({}))).toBeGreaterThan(5)
  })

  it('is stopped by an arch whose springing is below its height', () => {
    // 0.9 x 2.1, rise 0.45: the jambs end at 1.65 m.
    expect(WALKER_HEIGHT).toBe(1.8)
    expect(walkOut(cottage({ shape: 'arch', width: 0.9, height: 2.1, rise: 0.45, sill: 0 }))).toBeLessThan(3)
  })

  it('goes through an arch whose springing is at least its height', () => {
    // 1.0 x 2.4, rise 0.5: the jambs end at 1.9 m.
    expect(walkOut(cottage({ shape: 'arch', width: 1, height: 2.4, rise: 0.5, sill: 0 }))).toBeGreaterThan(5)
  })

  it('is stopped by a round opening, however big', () => {
    expect(walkOut(cottage({ shape: 'round', fill: 'none', width: 2, height: 2, sill: 0 }))).toBeLessThan(3)
  })
})
