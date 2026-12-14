import { describe, expect, it } from 'vitest'
import {
  ATLAS_COLUMNS,
  backFaceWeight,
  borderSource,
  chebyshevWeight,
  octDecode,
  octEncode,
  probeWeight,
  sphericalFibonacci,
  texelDirection,
  tileOrigin,
  type Vec3,
} from './octahedral'

const length = (v: Vec3) => Math.hypot(v[0], v[1], v[2])
const unit = (v: Vec3): Vec3 => [v[0] / length(v), v[1] / length(v), v[2] / length(v)]

/** a spread of directions, both hemispheres and the axes */
const directions: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  ...Array.from({ length: 50 }, (_, i) => sphericalFibonacci(i, 50)),
  unit([0.3, -0.8, -0.2]),
  unit([-0.6, 0.1, -0.9]),
]

describe('octahedral mapping', () => {
  it('round-trips directions', () => {
    for (const d of directions) {
      const back = octDecode(octEncode(d))
      expect(back[0]).toBeCloseTo(d[0], 6)
      expect(back[1]).toBeCloseTo(d[1], 6)
      expect(back[2]).toBeCloseTo(d[2], 6)
    }
  })

  it('keeps the square in [-1, 1] and decodes to unit length', () => {
    for (const d of directions) {
      const o = octEncode(d)
      expect(Math.abs(o[0])).toBeLessThanOrEqual(1 + 1e-9)
      expect(Math.abs(o[1])).toBeLessThanOrEqual(1 + 1e-9)
      expect(length(octDecode(o))).toBeCloseTo(1, 9)
    }
    expect(length(texelDirection(0, 0, 8))).toBeCloseTo(1, 9)
    expect(length(texelDirection(7, 3, 8))).toBeCloseTo(1, 9)
  })
})

describe('spherical Fibonacci rays', () => {
  it('are unit length and cover both hemispheres evenly', () => {
    const n = 64
    let up = 0
    const sum: Vec3 = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      const d = sphericalFibonacci(i, n)
      expect(length(d)).toBeCloseTo(1, 9)
      if (d[2] > 0) up++
      sum[0] += d[0]
      sum[1] += d[1]
      sum[2] += d[2]
    }
    expect(up).toBe(n / 2)
    expect(length(sum) / n).toBeLessThan(0.05)
  })
})

describe('the visibility weight', () => {
  it('is 1 when the point is closer than the mean distance', () => {
    expect(chebyshevWeight(1, 2, 4.1)).toBe(1)
    expect(chebyshevWeight(2, 2, 4)).toBe(1)
  })

  it('falls off past the mean, faster with less spread', () => {
    const wide = chebyshevWeight(3, 2, 4.5)
    const narrow = chebyshevWeight(3, 2, 4.01)
    expect(wide).toBeLessThan(1)
    expect(narrow).toBeLessThan(wide)
    expect(narrow).toBeGreaterThanOrEqual(0)
  })

  it('weighs a probe behind the surface less, never zero', () => {
    expect(backFaceWeight([0, 1, 0], [0, 1, 0])).toBeCloseTo(1.2)
    expect(backFaceWeight([0, -1, 0], [0, 1, 0])).toBeCloseTo(0.2)
    expect(probeWeight([0, -1, 0], [0, 1, 0], 5, 1, 1)).toBeGreaterThan(0)
    expect(probeWeight([0, 1, 0], [0, 1, 0], 0.5, 1, 1.1)).toBeCloseTo(1.2)
  })
})

describe('the atlas tiles', () => {
  it('fill rows of ATLAS_COLUMNS probes', () => {
    expect(tileOrigin(0, 10)).toEqual([0, 0])
    expect(tileOrigin(ATLAS_COLUMNS - 1, 10)).toEqual([(ATLAS_COLUMNS - 1) * 10, 0])
    expect(tileOrigin(ATLAS_COLUMNS + 2, 18)).toEqual([36, 18])
  })

  it('leave interior texels as they are and take every border texel from the interior', () => {
    const n = 8
    expect(borderSource(3, 4, n)).toEqual([3, 4])
    for (let x = 0; x <= n + 1; x++) {
      for (let y = 0; y <= n + 1; y++) {
        const [sx, sy] = borderSource(x, y, n)
        expect(sx).toBeGreaterThanOrEqual(1)
        expect(sx).toBeLessThanOrEqual(n)
        expect(sy).toBeGreaterThanOrEqual(1)
        expect(sy).toBeLessThanOrEqual(n)
      }
    }
  })

  it('copies across the seam: a border texel takes the direction just over the edge', () => {
    const n = 8
    // The square's edge folds onto itself mirrored: (u, -1 - e) is the direction of (-u, -1 + e).
    for (let x = 1; x <= n; x++) {
      const [sx, sy] = borderSource(x, 0, n)
      const u = ((x - 0.5) / n) * 2 - 1
      const mirrored = octDecode([-u, -1 + 1 / n])
      const source = texelDirection(sx - 1, sy - 1, n)
      expect(source[0]).toBeCloseTo(mirrored[0], 9)
      expect(source[1]).toBeCloseTo(mirrored[1], 9)
      expect(source[2]).toBeCloseTo(mirrored[2], 9)
    }
    // Corners take the opposite corner, all four standing for straight down the -z axis.
    expect(borderSource(0, 0, n)).toEqual([n, n])
    expect(borderSource(n + 1, n + 1, n)).toEqual([1, 1])
    expect(borderSource(n + 1, 0, n)).toEqual([1, n])
    expect(borderSource(0, n + 1, n)).toEqual([n, 1])
    expect(texelDirection(n - 1, n - 1, n)[2]).toBeLessThan(-0.7)
    expect(texelDirection(0, 0, n)[2]).toBeLessThan(-0.7)
  })
})
