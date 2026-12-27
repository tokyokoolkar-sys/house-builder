// v24 (SPEC 24c H4, H7): the walker passes under a wall whose bottom is HANG_HEIGHT or more over its feet.
import { describe, expect, it } from 'vitest'
import { STEP_UP, WALKER_HEIGHT, WALKER_RADIUS } from '../../core/constants'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { screenHouse, SCREEN_X } from '../../features/walls/hangingTrial'
import type { HouseDoc } from '../../core/types'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

function walk(world: WalkWorld, state: WalkState, seconds: number): WalkState {
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
  return s
}

/** One wall across x on z = 0, on a 3.3 m ground, its bottom as given. */
function hung(base: number): HouseDoc {
  const doc = docWith({ w: [-4, 0, 4, 0] })
  doc.levels = [{ id: 'ground', height: 3.3 }]
  doc.walls.w.base = base
  return doc
}

/** From z = 2, walking towards -z (yaw 0) across the wall's line. */
function across(doc: HouseDoc): WalkState {
  const world = walkWorld(doc)
  const start = standAt(world, { x: 0, z: 2 }, STEP_UP)
  expect(start).not.toBeNull()
  return walk(world, { ...start!, yaw: 0 }, 3)
}

describe('walking under a hanging wall (SPEC H4)', () => {
  it("draws the wall's bodies from its bottom, 2.3 m", () => {
    const bottoms = walkWorld(hung(2.3)).blockers.map((b) => b.bottom)
    expect(bottoms.length).toBeGreaterThan(0)
    for (const bottom of bottoms) expect(bottom).toBeCloseTo(2.3)
  })

  it('passes under a 2.3 m bottom, and under one at exactly the walker\'s height', () => {
    expect(across(hung(2.3)).position.z).toBeLessThan(-1)
    expect(across(hung(WALKER_HEIGHT)).position.z).toBeLessThan(-1)
  })

  it('is stopped by a 1.5 m bottom', () => {
    expect(across(hung(1.5)).position.z).toBeCloseTo(0.075 + WALKER_RADIUS, 4)
  })

  it('is stopped by one 1.5 m over the raised floor behind it, though it hangs 1.8 m over the ground before it', () => {
    const doc = hung(WALKER_HEIGHT)
    // Its edge 0.05 m before the wall's face: a front foot is on the ground still when the body has stepped up.
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [{ x: -3, z: 0.125 }, { x: 3, z: 0.125 }, { x: 3, z: -4 }, { x: -3, z: -4 }], height: 0.3, finish: { kind: 'concrete', color: '#c8c4bc' }, sideFinish: { kind: 'plaster', color: '#e9e4da' } }
    expect(across(doc).position.z).toBeGreaterThan(0.075 + WALKER_RADIUS - 1e-6)
  })

  it('takes a door in a hanging wall for no doorway (SPEC H7)', () => {
    const doc = addOpening(hung(2.3), 'door', 'w', 4)
    const bottoms = walkWorld(doc).blockers.map((b) => b.bottom)
    for (const bottom of bottoms) expect(bottom).toBeGreaterThanOrEqual(2.3 - 1e-9)
    expect(across(doc).position.z).toBeLessThan(-1)
  })

  it('walks in from the street under the screen of the glass house trial', () => {
    const doc = screenHouse()
    const world = walkWorld(doc)
    // The lot ends 0.3 m past the screen's line (23.5 m wide).
    const start = standAt(world, { x: SCREEN_X + 0.28, z: 0 }, STEP_UP)
    expect(start).not.toBeNull()
    // yaw +pi/2 looks towards -x.
    const end = walk(world, { ...start!, yaw: Math.PI / 2 }, 2)
    expect(end.position.x).toBeLessThan(SCREEN_X - 0.5)
  })
})
