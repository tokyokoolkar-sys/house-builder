import { describe, expect, it } from 'vitest'
import { STAIR_MAX_RISE } from './constants'
import { stairFootprint, stairLength, stairRise, stairRisers } from './stairs'

describe('stair size', () => {
  it.each([
    [3, 17],
    [2.4, 14],
    [2.7, 15],
    [4, 23],
    [3.06, 17],
    [3.07, 18],
  ])('a %d m level needs %d risers', (height, risers) => {
    expect(stairRisers(height)).toBe(risers)
  })

  it.each([2.4, 2.5, 3, 3.3, 3.9, 4])('never lets a step rise more than 18 cm (%d m)', (height) => {
    expect(stairRise(height)).toBeLessThanOrEqual(STAIR_MAX_RISE + 1e-9)
    expect(stairRise(height) * stairRisers(height)).toBeCloseTo(height)
  })

  it('is one tread shorter than its risers: about 4.5 m for 3 m', () => {
    expect(stairLength(3)).toBeCloseTo(16 * 0.28)
  })
})

describe('stairFootprint', () => {
  const corners = (dir: 0 | 1 | 2 | 3) => stairFootprint({ at: { x: 1, z: 2 }, dir, width: 1 }, 3)
  const length = 16 * 0.28

  it('runs from the foot along +x, half the width to each side', () => {
    const [a, b, c, d] = corners(0)
    expect(a).toEqual({ x: 1, z: 2.5 })
    expect(b.x).toBeCloseTo(1 + length)
    expect(b.z).toBeCloseTo(2.5)
    expect(c.x).toBeCloseTo(1 + length)
    expect(c.z).toBeCloseTo(1.5)
    expect(d).toEqual({ x: 1, z: 1.5 })
  })

  it.each([
    [1, { x: 1, z: 2 + length }],
    [2, { x: 1 - length, z: 2 }],
    [3, { x: 1, z: 2 - length }],
  ] as const)('climbs the way dir %d says', (dir, head) => {
    const [a, b, c, d] = corners(dir)
    const mid = { x: (b.x + c.x) / 2, z: (b.z + c.z) / 2 }
    expect(mid.x).toBeCloseTo(head.x)
    expect(mid.z).toBeCloseTo(head.z)
    expect(Math.hypot(a.x - d.x, a.z - d.z)).toBeCloseTo(1)
  })

  it('winds the same way for every direction', () => {
    const area = (p: { x: number; z: number }[]) =>
      p.reduce((sum, q, i) => sum + q.x * p[(i + 1) % p.length].z - p[(i + 1) % p.length].x * q.z, 0) / 2
    const areas = ([0, 1, 2, 3] as const).map((dir) => area(corners(dir)))
    for (const a of areas) expect(a).toBeCloseTo(areas[0])
    expect(Math.abs(areas[0])).toBeCloseTo(length)
  })
})
