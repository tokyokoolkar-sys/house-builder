import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { gableFrame, isRectangle, offsetPolygon } from './geometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rotate = (p: Vec2, degrees: number): Vec2 => {
  const r = (degrees * Math.PI) / 180
  return at(p.x * Math.cos(r) - p.z * Math.sin(r), p.x * Math.sin(r) + p.z * Math.cos(r))
}
const rectangle = (w: number, d: number): Vec2[] => [at(0, 0), at(w, 0), at(w, d), at(0, d)]

describe('isRectangle', () => {
  it('accepts a rectangle, a rotated rectangle and a square', () => {
    expect(isRectangle(rectangle(4, 3))).toBe(true)
    expect(isRectangle(rectangle(4, 3).map((p) => rotate(p, 30)))).toBe(true)
    expect(isRectangle(rectangle(2, 2))).toBe(true)
  })

  it('refuses a trapezoid, a triangle and a pentagon', () => {
    expect(isRectangle([at(0, 0), at(4, 0), at(3, 3), at(1, 3)])).toBe(false)
    expect(isRectangle([at(0, 0), at(4, 0), at(0, 3)])).toBe(false)
    expect(isRectangle([at(0, 0), at(4, 0), at(4, 3), at(2, 4), at(0, 3)])).toBe(false)
  })

  it('refuses a rectangle with a corner that is 2 degrees off square', () => {
    const skewed = [at(0, 0), at(4, 0), at(4 + 3 * Math.sin(0.035), 3), at(0, 3)]
    expect(isRectangle(skewed)).toBe(false)
  })
})

describe('offsetPolygon', () => {
  it('grows a 4 × 3 rectangle by 0.3 into a 4.6 × 3.6 one', () => {
    const grown = offsetPolygon(rectangle(4, 3), 0.3)
    expect(grown).toHaveLength(4)
    expect(Math.abs(signedArea(grown))).toBeCloseTo(4.6 * 3.6, 9)
    expect(Math.min(...grown.map((p) => p.x))).toBeCloseTo(-0.3, 9)
    expect(Math.max(...grown.map((p) => p.z))).toBeCloseTo(3.3, 9)
  })

  it('grows the same shape whichever way it winds', () => {
    const forward = offsetPolygon(rectangle(4, 3), 0.3)
    const backward = offsetPolygon([...rectangle(4, 3)].reverse(), 0.3)
    expect(Math.abs(signedArea(backward))).toBeCloseTo(Math.abs(signedArea(forward)), 9)
  })

  it('keeps every vertex of an L-shape within 2·d·√2 of its source corner', () => {
    const L = [at(0, 0), at(4, 0), at(4, 2), at(2, 2), at(2, 4), at(0, 4)]
    const d = 0.3
    const grown = offsetPolygon(L, d)
    for (const p of grown) {
      const nearest = Math.min(...L.map((c) => Math.hypot(p.x - c.x, p.z - c.z)))
      expect(nearest).toBeLessThanOrEqual(2 * d * Math.SQRT2 + 1e-9)
    }
  })

  it('bevels a very sharp corner instead of letting the miter run away', () => {
    const spike = [at(0, 0), at(10, 0.2), at(0, 0.4)]
    const grown = offsetPolygon(spike, 0.3)
    expect(grown.length).toBeGreaterThan(spike.length)
    for (const p of grown) {
      const nearest = Math.min(...spike.map((c) => Math.hypot(p.x - c.x, p.z - c.z)))
      expect(nearest).toBeLessThanOrEqual(2 * 0.3 + 1e-9)
    }
  })
})

describe('gableFrame', () => {
  const pitch = 35
  const tan = Math.tan((pitch * Math.PI) / 180)

  it('runs the ridge along the first edge when asked, at the height for half the depth', () => {
    const { ridge, ridgeHeight } = gableFrame(rectangle(4, 3), pitch, true, 3)
    expect(ridgeHeight).toBeCloseTo(WALL_HEIGHT + 1.5 * tan, 9)
    expect(ridge[0].z).toBeCloseTo(1.5, 9)
    expect(ridge[1].z).toBeCloseTo(1.5, 9)
    expect(Math.abs(ridge[1].x - ridge[0].x)).toBeCloseTo(4, 9)
  })

  it('runs the ridge along the second edge otherwise, at the height for half the width', () => {
    const { ridge, ridgeHeight } = gableFrame(rectangle(4, 3), pitch, false, 3)
    expect(ridgeHeight).toBeCloseTo(WALL_HEIGHT + 2 * tan, 9)
    expect(ridge[0].x).toBeCloseTo(2, 9)
    expect(ridge[1].x).toBeCloseTo(2, 9)
    expect(Math.abs(ridge[1].z - ridge[0].z)).toBeCloseTo(3, 9)
  })

  it('puts the eaves on the two long edges parallel to the ridge', () => {
    const { eaves } = gableFrame(rectangle(4, 3), pitch, true, 3)
    expect(eaves).toHaveLength(2)
    expect(eaves.map(([a]) => a.z).sort((p, q) => p - q)).toEqual([0, 3])
    for (const [a, b] of eaves) expect(a.z).toBeCloseTo(b.z, 9)
  })
})
