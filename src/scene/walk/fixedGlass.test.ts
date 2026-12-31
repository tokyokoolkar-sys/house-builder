// v25 (SPEC V5-V7): fixed glass stops the walker where it is set; sliding glass and doors do not.
import { describe, expect, it } from 'vitest'
import { STEP_UP, WALKER_RADIUS } from '../../core/constants'
import type { HouseDoc, Opening } from '../../core/types'
import { DOOR_SPECS } from '../../features/bar/partPictures'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

function walk(world: WalkWorld, state: WalkState, seconds: number): WalkState {
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
  return s
}

/** One wall across x on z = 0 (0.15 m thick), 8 m long, with one opening in its middle, and the walker from z = 2 walking to -z. */
function across(change: (opening: Opening) => Opening, preset: 'glassWall' | 'door' = 'glassWall'): WalkState {
  const doc: HouseDoc = docWith({ w: [-4, 0, 4, 0] })
  doc.levels = [{ id: 'ground', height: 3.3 }]
  addOpening(doc, 'o', 'w', 4, preset)
  doc.openings.o = change(doc.openings.o)
  const world = walkWorld(doc)
  const start = standAt(world, { x: 0, z: 2 }, STEP_UP)!
  return walk(world, { ...start, yaw: 0 }, 4)
}

const BLOCKS = {
  pattern: 'blocks' as const,
  size: 0.03,
  tint: 'clear' as const,
  roughness: 0,
  block: { w: 0.235, h: 0.05, joint: 0.006 },
}

describe('fixed glass (SPEC v25 V6, V7)', () => {
  it('stops the walker when it is block glass at sill 0, with no glazing set', () => {
    const end = across((o) => ({ ...o, glass: BLOCKS }))
    expect(end.position.z).toBeCloseTo(0.075 + WALKER_RADIUS, 4)
  })

  it('lets the walker through a glass wall with no pattern (the glassWall preset), at sill 0', () => {
    expect(across((o) => o).position.z).toBeLessThan(-1)
  })

  it('stops the walker at glass with glazing fixed', () => {
    const end = across((o) => ({ ...o, glazing: 'fixed' }))
    expect(end.position.z).toBeCloseTo(0.075 + WALKER_RADIUS, 4)
  })

  it('lets the walker through block glass that is set to slide', () => {
    expect(across((o) => ({ ...o, glass: BLOCKS, glazing: 'sliding' })).position.z).toBeLessThan(-1)
  })

  it('v57: lets the walker through a glass door that swings, and not through glass blocks so set, which do not (SPEC v57 rules 49 and 55)', () => {
    const door = { ...DOOR_SPECS.swing, width: 1.2 }
    expect(across((o) => ({ ...o, ...door })).position.z).toBeLessThan(-1)
    expect(across((o) => ({ ...o, ...door, glass: BLOCKS })).position.z).toBeCloseTo(0.075 + WALKER_RADIUS, 4)
  })

  it('lets the walker through a door with glazing fixed: glazing does not change a door', () => {
    expect(across((o) => ({ ...o, glazing: 'fixed' }), 'door').position.z).toBeLessThan(-1)
  })
})
