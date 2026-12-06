import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import type { Wall } from '../../core/types'
import { wallRotationY } from '../walls/wallMath'
import { curvedPatchGeometry, PATCH_DEPTH, PATCH_LIFT, paintPatch } from './patch'

const wall = (ax: number, az: number, bx: number, bz: number): Wall => ({
  id: 'w', levelId: 'ground',
  a: { x: ax, z: az },
  b: { x: bx, z: bz },
  bulge: 0,
  finish: {
    left: { kind: 'plaster', color: 'chalk' },
    right: { kind: 'plaster', color: 'chalk' },
  },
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
    expect(paintPatch(east, 'left', 0.3)).toMatchObject({
      height: 0.3,
      position: [2, 0.15, expect.any(Number)],
    })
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

describe('curved paint strip', () => {
  // A 4 m chord bowed 1 m toward -z: radius 2.5, centre (2, 1.5). See arc.ts.
  const centre = { x: 2, z: 1.5 }
  const radius = 2.5
  const curved: Wall = { ...wall(0, 0, 4, 0), bulge: 1 }

  // Each vertex is a pair of points at the bottom and top of the strip.
  const vertices = (side: 'left' | 'right', height: number) => {
    const { position } = curvedPatchGeometry(curved, side, height).attributes
    const out: { x: number; y: number; z: number }[] = []
    for (let i = 0; i < position.count; i++)
      out.push({
        x: position.getX(i),
        y: position.getY(i),
        z: position.getZ(i),
      })
    return out
  }
  const fromCentre = (p: { x: number; z: number }) => Math.hypot(p.x - centre.x, p.z - centre.z)

  it('puts the left strip on the arc, pushed off the face by the wall offset', () => {
    const offset = WALL_THICKNESS / 2 + PATCH_LIFT
    const distances = vertices('left', 3).map(fromCentre)
    for (const d of distances) expect(d).toBeCloseTo(radius + offset, 6)
  })

  it('puts the right strip on the other side of the arc', () => {
    const offset = WALL_THICKNESS / 2 + PATCH_LIFT
    const distances = vertices('right', 3).map(fromCentre)
    for (const d of distances) expect(d).toBeCloseTo(radius - offset, 6)
  })

  it('raises every vertex to the given height, from the floor', () => {
    // Positions are stored as float32, so the top is 2.4 only to about 1e-7.
    const ys = new Set(vertices('left', 2.4).map((v) => v.y))
    expect([...ys]).toHaveLength(2)
    expect(Math.min(...ys)).toBe(0)
    expect(Math.max(...ys)).toBeCloseTo(2.4, 6)
  })

  it('builds two triangles per sampled segment', () => {
    const geometry = curvedPatchGeometry(curved, 'left', 3)
    const segments = geometry.attributes.position.count / 2 - 1
    expect(geometry.index?.count).toBe(segments * 6)
  })
})
