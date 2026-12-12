import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { standAt, walkStep, walkWorld, type WalkInput } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

describe('the walker (phase A stubs)', () => {
  it('stands on the ground where it is put, and stays there', () => {
    const world = walkWorld(emptyDoc())
    const state = standAt(world, { x: 1, z: -2 })
    expect(state).toEqual({ position: { x: 1, y: 0, z: -2 }, yaw: 0, pitch: 0, falling: 0 })
    expect(walkStep(world, state!, { ...still, forward: true }, 1 / 60)).toBe(state)
  })
})
