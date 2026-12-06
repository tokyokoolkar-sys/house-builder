import { describe, expect, it } from 'vitest'
import { pointInPolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { insetRing } from './outline'

const ring = (...points: [number, number][]): Vec2[] => points.map(([x, z]) => ({ x, z }))
const rounded = (points: Vec2[]) => points.map(({ x, z }) => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000])

describe('insetRing', () => {
  it('moves a rectangle in on every side, whichever way it winds', () => {
    const inside = [
      [0.1, 0.1],
      [5.9, 0.1],
      [5.9, 3.9],
      [0.1, 3.9],
    ]
    expect(rounded(insetRing(ring([0, 0], [6, 0], [6, 4], [0, 4]), 0.1))).toEqual(inside)
    expect(rounded(insetRing(ring([0, 4], [6, 4], [6, 0], [0, 0]), 0.1))).toEqual([...inside].reverse())
  })

  it('moves a concave corner off both its walls, still inside the room', () => {
    // An L: the inner corner at (3, 2) moves to (2.9, 1.9), off both walls that meet there.
    const l = ring([0, 0], [6, 0], [6, 2], [3, 2], [3, 4], [0, 4])
    const inset = insetRing(l, 0.1)
    expect(rounded([inset[3]])).toEqual([[2.9, 1.9]])
    for (const point of inset) expect(pointInPolygon(point, l)).toBe(true)
  })

  it('stops a sharp corner short of running across the room', () => {
    const sliver = ring([0, 0], [10, 0], [0, 0.5])
    const tip = insetRing(sliver, 0.1)[1]
    expect(Math.hypot(tip.x - 10, tip.z)).toBeCloseTo(0.4)
  })
})
