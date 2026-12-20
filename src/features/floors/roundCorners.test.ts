// v46 (SPEC v46 rules 18-20): rounding an outline's corners, checked against shapes whose answer is known in closed form.
import { describe, expect, it } from 'vitest'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { roundCorners } from './roundCorners'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const area = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))
/** the largest turn between neighbouring edges, degrees */
function sharpest(ring: readonly Vec2[]): number {
  let most = 0
  ring.forEach((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length]
    const b = ring[(i + 1) % ring.length]
    const din = { x: p.x - a.x, z: p.z - a.z }
    const dout = { x: b.x - p.x, z: b.z - p.z }
    most = Math.max(most, Math.abs(Math.atan2(din.x * dout.z - din.z * dout.x, din.x * dout.x + din.z * dout.z)))
  })
  return (most * 180) / Math.PI
}
const regular = (sides: number, r: number): Vec2[] =>
  Array.from({ length: sides }, (_, i) => ({ x: r * Math.cos((2 * Math.PI * i) / sides), z: r * Math.sin((2 * Math.PI * i) / sides) }))
/** distance from p to the nearest edge of the ring */
function offRing(p: Vec2, ring: readonly Vec2[]): number {
  let best = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f))
  })
  return best
}

describe('roundCorners (SPEC v46 rule 18)', () => {
  it('rounds each corner of a square with one arc of the radius: area s² − (4 − π)R²', () => {
    const out = roundCorners(rect(0, 0, 4, 4), 1)
    expect(area(out)).toBeCloseTo(16 - (4 - Math.PI), 2)
    expect(sharpest(out)).toBeLessThanOrEqual(3 + 1e-6)
    // Each arc starts R along its run: the corner's own point is gone, the run's middle kept straight.
    expect(out.some((p) => p.x === 0 && p.z === 0)).toBe(false)
    expect(out.filter((p) => Math.abs(p.z) < 1e-9).map((p) => p.x).sort((a, b) => a - b)).toEqual([expect.closeTo(1, 9), expect.closeTo(3, 9)])
  })

  it('a square rounded by half its side or more is the circle in it', () => {
    const out = roundCorners(rect(0, 0, 4, 4), 3)
    for (const p of out) expect(Math.hypot(p.x - 2, p.z - 2)).toBeCloseTo(2, 9)
    expect(area(out)).toBeCloseTo(4 * Math.PI, 1)
  })

  it('shares a short run between its two corners: a 2 by 6 rectangle at R = 3 is a stadium, area 8 + π', () => {
    const out = roundCorners(rect(0, 0, 6, 2), 3)
    expect(area(out)).toBeCloseTo(8 + Math.PI, 2)
    expect(isSimplePolygon(out)).toBe(true)
  })

  it('turns either way alike: the ring wound the other way rounds to the same area', () => {
    const ring = [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 5 }, { x: 0, z: 5 }]
    const there = roundCorners(ring, 0.8)
    const back = roundCorners([...ring].reverse(), 0.8)
    expect(area(back)).toBeCloseTo(area(there), 9)
    // The L's inner corner is rounded too, adding what it fills: (4 − π)/4 R² there, the five outer ones lose as much each.
    expect(area(there)).toBeCloseTo(16 - 5 * ((4 - Math.PI) / 4) * 0.64 + ((4 - Math.PI) / 4) * 0.64, 2)
  })

  it('a point turning less than 12° is no corner; 12° or more is (CORNER_TURN)', () => {
    const fine = regular(36, 3) // turns 10° a point
    expect(roundCorners(fine, 1)).toBe(fine)
    const coarse = regular(30, 3) // turns 12° a point
    expect(roundCorners(coarse, 1)).not.toBe(coarse)
  })

  it('a sampled curve (3° a step) keeps its samples; where it meets a straight run at an angle, that corner rounds', () => {
    // A half disc: the arc's samples are no corners, the two ends of the diameter are.
    const half: Vec2[] = [...Array.from({ length: 61 }, (_, i) => ({ x: 2 * Math.cos((Math.PI * i) / 60), z: 2 * Math.sin((Math.PI * i) / 60) }))]
    const out = roundCorners(half, 0.5)
    expect(out).not.toBe(half)
    expect(isSimplePolygon(out)).toBe(true)
    expect(sharpest(out)).toBeLessThanOrEqual(3.05)
    expect(area(out)).toBeLessThan(area(half))
  })

  it('nothing to round gives the very ring back (rule 20)', () => {
    const square = rect(0, 0, 4, 4)
    expect(roundCorners(square, 0)).toBe(square)
    expect(roundCorners(square, () => 0)).toBe(square)
    expect(roundCorners(square, 1, { square: () => true })).toBe(square)
    const circle = regular(120, 2)
    expect(roundCorners(circle, 1)).toBe(circle)
  })

  it('takes each corner’s own radius', () => {
    const out = roundCorners(rect(0, 0, 4, 4), (i) => (i === 0 ? 1 : 0))
    // Only the corner at the first point rounds: the other three keep their points.
    expect(out.filter((p) => (p.x === 4 || p.x === 0) && (p.z === 0 || p.z === 4))).toHaveLength(3)
    expect(area(out)).toBeCloseTo(16 - (4 - Math.PI) / 4, 2)
  })
})

describe('rule 19 in roundCorners: square corners, and what must stay covered', () => {
  it('a square corner keeps its very point; its neighbours still round', () => {
    const out = roundCorners(rect(0, 0, 4, 4), 1, { square: (p) => p.x === 0 && p.z === 0 })
    expect(out).toContainEqual({ x: 0, z: 0 })
    expect(area(out)).toBeCloseTo(16 - (3 * (4 - Math.PI)) / 4, 2)
  })

  it('a corner over a wall’s outer corner o in from both edges rounds to o(2 + √2) at most, just touching it', () => {
    const o = 0.3
    // The slab's corner at the origin; a wall's footprint whose outer corner is at (o, o).
    const wall = rect(o, o, 4, o + 0.2)
    const out = roundCorners(rect(0, 0, 20, 20), 1.5, { inside: [wall] })
    const limit = o * (2 + Math.SQRT2)
    // Where the corner's arc meets the run along z = 0: R along it, for a right angle.
    const start = Math.min(...out.filter((p) => Math.abs(p.z) < 1e-9).map((p) => p.x))
    expect(start).toBeCloseTo(limit, 5)
    expect(offRing({ x: o, z: o }, out)).toBeLessThan(1e-5)
    for (const p of wall) expect(pointInPolygon(p, out) || offRing(p, out) < 1e-6).toBe(true)
    // The far corners, with no wall, take the whole radius.
    expect(Math.max(...out.filter((p) => Math.abs(p.z) < 1e-9).map((p) => p.x))).toBeCloseTo(20 - 1.5, 9)
  })

  it('where the outline is flush with the wall’s outer corner, the corner stays square', () => {
    const out = roundCorners(rect(0, 0, 20, 20), 1.5, { inside: [rect(0, 0, 4, 0.2)] })
    expect(out).toContainEqual({ x: 0, z: 0 })
  })

  it('a wall inside a corner that turns against the winding is no limit: rounding there only adds', () => {
    // An L; the wall sits in the notch, outside the slab, against the inner corner.
    const ring = [{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 3 }, { x: 3, z: 3 }, { x: 3, z: 6 }, { x: 0, z: 6 }]
    const out = roundCorners(ring, 1, { inside: [rect(3.2, 3.2, 4, 4)] })
    expect(out).not.toContainEqual({ x: 3, z: 3 })
  })

  it('an arc never cuts off another part of the outline: a thin notch keeps its sides', () => {
    // A U with a 0.4 m slot: the slot's corners round within it and the outline stays one simple ring.
    const ring = [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 5 }, { x: 2.7, z: 5 }, { x: 2.7, z: 1 }, { x: 2.3, z: 1 }, { x: 2.3, z: 5 }, { x: 0, z: 5 }]
    const out = roundCorners(ring, 3)
    expect(isSimplePolygon(out)).toBe(true)
    expect(area(out)).toBeGreaterThan(0.5 * area(ring))
  })
})

// v46 phase C review: what the first cut got wrong.
describe('roundCorners: an arc as long as its run, and walls it must leave whole', () => {
  const K = 1 - Math.PI / 4
  const turned = (ring: Vec2[], angle: number): Vec2[] =>
    ring.map(({ x, z }) => ({ x: x * Math.cos(angle) - z * Math.sin(angle), z: x * Math.sin(angle) + z * Math.cos(angle) }))

  it('a corner whose arc takes its whole run beside a square corner is a quarter circle, not a chamfer, at any turn', () => {
    // A 3 × 1.2 balcony against a wall along z = 0: those two corners square, the free two round by 1.2 (their short run).
    for (const angle of [0, 0.4, 0.9, 1.3]) {
      const ring = turned(rect(0, 0, 3, 1.2), angle)
      const wall = [ring[0], ring[1]]
      const out = roundCorners(ring, 1.5, { square: (p) => wall.some((w) => Math.hypot(p.x - w.x, p.z - w.z) < 1e-9) })
      expect(out.length).toBeGreaterThan(20)
      expect(area(out)).toBeCloseTo(3.6 - 2 * K * 1.44, 2)
    }
  })

  it('a free corner on a long thin outline rounds by its short run whatever the radius asked', () => {
    const ring = turned(rect(0, 0, 4, 1), 0.7)
    const keep = ring.slice(0, 3)
    const out = roundCorners(ring, 3, { square: (p) => keep.some((w) => Math.hypot(p.x - w.x, p.z - w.z) < 1e-9) })
    expect(area(out)).toBeCloseTo(4 - K, 2)
  })

  it('a wall band crossing the corner with no point in the piece is still left covered', () => {
    const square = rect(0, 0, 4, 4)
    const band = [
      { x: 3, z: -0.2 },
      { x: 4.2, z: 1 },
      { x: 4.2, z: 1.2 },
      { x: 2.8, z: -0.2 },
    ]
    const corner = { x: 4, z: 0 }
    for (const R of [1, 1.5, 2, 3]) {
      const out = roundCorners(square, R, { square: (p) => Math.hypot(p.x - corner.x, p.z - corner.z) > 1e-9, inside: [band] })
      // The band's middle line, wherever it lies under the square, stays under the outline.
      for (let s = 0.2; s <= 0.8; s += 0.05) expect(pointInPolygon({ x: 2.9 + 1.3 * s, z: -0.2 + 1.3 * s }, out)).toBe(true)
    }
  })

  it('a corner over a wall (the wall round the corner itself) stays square', () => {
    const square = rect(0, 0, 4, 4)
    const out = roundCorners(square, 1, { inside: [rect(3.9, -0.1, 4.1, 0.1)] })
    expect(out).toContainEqual({ x: 4, z: 0 })
    expect(area(out)).toBeCloseTo(16 - 3 * K, 2)
  })
})
