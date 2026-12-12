// v16: the walker at a corner window (SPEC v16 rule 10): it meets what is drawn.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS, STEP_UP } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
const wall = (id: string, a: Vec2, b: Vec2): Wall => ({
  id,
  levelId: 'ground',
  a,
  b,
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})
const glass = (id: string, wallId: string, offset: number, sill: number): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  width: 1.2,
  height: 2.1,
  sill,
})

/** An L of two 4 m walls meeting at (4, 0), with glass at `sill` on each running into the corner. */
function corner(sill: number): HouseDoc {
  const doc = emptyDoc()
  doc.walls.h = wall('h', { x: 0, z: 0 }, { x: 4, z: 0 })
  doc.walls.v = wall('v', { x: 4, z: 0 }, { x: 4, z: 4 })
  doc.openings.x = glass('x', 'h', 3.4, sill)
  doc.openings.y = glass('y', 'v', 0.6, sill)
  return doc
}

/** Where the walker ends, walking from inside the L out across its corner for four seconds. */
function walkOut(doc: HouseDoc): { x: number; z: number } {
  const world = walkWorld(doc)
  const start = standAt(world, { x: 3.3, z: 0.7 }, STEP_UP)!
  // Towards +x and -z: yaw 0 looks towards -z.
  let state: WalkState = { ...start, yaw: Math.atan2(-1, 1) }
  for (let i = 0; i < 240; i++) state = walkStep(world, state, { ...still, forward: true }, 1 / 60)
  return { x: state.position.x, z: state.position.z }
}

describe('the walker at a corner window', () => {
  it('passes through a floor-height corner window, whose corner is open', () => {
    const end = walkOut(corner(0))
    expect(end.x).toBeGreaterThan(4.5)
    expect(end.z).toBeLessThan(-0.5)
  })

  it('is stopped by a corner window above the floor', () => {
    const end = walkOut(corner(1))
    expect(end.x).toBeLessThan(4)
    expect(end.z).toBeGreaterThan(0)
  })
})
