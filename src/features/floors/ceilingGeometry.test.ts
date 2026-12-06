import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { ceilingGeometry } from './ceilingGeometry'

const sq = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

/** The area of the geometry's faces, and the lowest y component of their normals. */
function measure(polygon: Vec2[], holes: Vec2[][]) {
  const geometry = ceilingGeometry(polygon, holes)
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  let area = 0
  let highest = -Infinity
  for (let i = 0; i < p.count; i += 3) {
    area +=
      Math.abs((p.getZ(i + 1) - p.getZ(i)) * (p.getX(i + 2) - p.getX(i)) - (p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i))) / 2
  }
  for (let i = 0; i < n.count; i++) highest = Math.max(highest, n.getY(i))
  return { area, highest, flat: new Set(Array.from({ length: p.count }, (_, i) => p.getY(i))) }
}

describe('ceilingGeometry', () => {
  it('covers the room, flat at y = 0, every face pointing down', () => {
    const { area, highest, flat } = measure(sq(0, 0, 4, 3), [])
    expect(area).toBeCloseTo(12)
    expect(highest).toBeCloseTo(-1)
    expect([...flat]).toEqual([0])
  })

  it('leaves out the holes of the slab above', () => {
    expect(measure(sq(0, 0, 4, 3), [sq(1, 1, 2, 2)]).area).toBeCloseTo(11)
  })

  it('leaves out a hole that reaches past the room by what lies inside it only', () => {
    expect(measure(sq(0, 0, 4, 3), [sq(3, 1, 6, 2)]).area).toBeCloseTo(12 - 1)
  })

  it('has texture coordinates in metres', () => {
    const uv = ceilingGeometry(sq(2, 3, 6, 5), []).getAttribute('uv')
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
    expect([Math.min(...us), Math.max(...us)]).toEqual([2, 6])
  })
})
