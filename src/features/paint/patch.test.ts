import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import type { Wall } from '../../core/types'
import { wallRotationY } from '../walls/wallMath'
import { PATCH_DEPTH, PATCH_LIFT, paintPatch } from './patch'

const wall = (ax: number, az: number, bx: number, bz: number): Wall => ({
  id: 'w',
  a: { x: ax, z: az },
  b: { x: bx, z: bz },
  bulge: 0,
  paint: { left: 'chalk', right: 'chalk' },
})

describe('paint patch', () => {
  // (0,0)→(4,0): left of an eastward wall is -z (see wallLeftNormal).
  const east = wall(0, 0, 4, 0)

  it('puts the left patch on the -z side and the right patch on the +z side', () => {
    expect(paintPatch(east, 'left', 3).position[2]).toBeLessThan(0)
    expect(paintPatch(east, 'right', 3).position[2]).toBeGreaterThan(0)
  })

  it('sits just off the face, on the far side of the wall thickness', () => {
    const offset = WALL_THICKNESS / 2 + PATCH_LIFT
    expect(paintPatch(east, 'left', 3).position[2]).toBeCloseTo(-offset)
    expect(paintPatch(east, 'right', 3).position[2]).toBeCloseTo(offset)
  })

  it('centres the patch along the wall and spans its whole length', () => {
    const patch = paintPatch(east, 'left', 3)
    expect(patch.position[0]).toBeCloseTo(2)
    expect(patch.width).toBe(4)
  })

  it('takes its height from the argument and stands on the floor', () => {
    expect(paintPatch(east, 'left', 0.3)).toMatchObject({ height: 0.3, position: [2, 0.15, expect.any(Number)] })
    expect(paintPatch(east, 'left', 3).height).toBe(3)
  })

  it('turns to the same rotation as the wall mesh', () => {
    const north = wall(2, 5, 2, 1)
    expect(paintPatch(east, 'left', 3).rotationY).toBe(wallRotationY(east))
    expect(paintPatch(north, 'right', 3).rotationY).toBe(wallRotationY(north))
  })

  it('keeps the sides correct for a wall running along z', () => {
    // (0,0)→(0,3): left of a northward wall is +x.
    const south = wall(0, 0, 0, 3)
    expect(paintPatch(south, 'left', 3).position[0]).toBeGreaterThan(0)
    expect(paintPatch(south, 'right', 3).position[0]).toBeLessThan(0)
  })

  it('has a depth small enough to read as a film of paint', () => {
    expect(PATCH_DEPTH).toBeLessThan(WALL_THICKNESS / 10)
  })
})
