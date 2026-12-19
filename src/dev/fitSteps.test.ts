import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../core/types'
import { grow } from '../features/floors/slab'
import { polyline } from '../features/walls/arc'
import { jogs, outlineSteps } from './fitSteps'

const P = (x: number, z: number): Vec2 => ({ x, z })

describe('steps (v43 S1): a jog in a drawn edge', () => {
  it('finds the square step left where two pieces of one straight edge move out by different amounts', () => {
    const ring = [P(0, 0), P(2, 0), P(4, 0), P(4, 4), P(0, 4)]
    const found = jogs(grow(ring, (i) => (i === 0 ? 0.077 : 0)))
    expect(found).toHaveLength(1)
    expect(found[0].by).toBeCloseTo(0.077, 6)
    expect(found[0].at.x).toBeCloseTo(2, 6)
  })

  it('finds the step where a straight edge moved out meets the curve it runs into, which did not move', () => {
    // A straight edge along z = 0 running into a quarter circle that turns up to (5, 1); the straight edge moves out alone.
    const curve = polyline({ a: P(4, 0), b: P(5, 1), bulge: 1 - Math.SQRT1_2 })
    const ring = [P(0, 0), ...curve.slice(0, -1), P(5, 1), P(5, 4), P(0, 4)]
    const found = jogs(grow(ring, (i) => (i === 0 ? 0.077 : 0)))
    expect(found).toHaveLength(1)
    expect(found[0].by).toBeCloseTo(0.077, 3)
  })

  it('finds none in a rectangle, an L, a sampled circle, or a ring moved out evenly', () => {
    const rectangle = [P(0, 0), P(4, 0), P(4, 3), P(0, 3)]
    const ell = [P(0, 0), P(4, 0), P(4, 1), P(1, 1), P(1, 4), P(0, 4)]
    const circle = [...polyline({ a: P(-1, 0), b: P(1, 0), bulge: 1 }).slice(0, -1), ...polyline({ a: P(1, 0), b: P(-1, 0), bulge: 1 }).slice(0, -1)]
    for (const ring of [rectangle, ell, circle, grow(circle, () => 0.08), grow(ell, () => 0.077)]) expect(jogs(ring)).toEqual([])
  })

  it('takes a jog longer than half a metre for part of the shape, and a bend of under 45° for a bend', () => {
    expect(jogs([P(0, 0), P(2, 0), P(2, -0.6), P(4, -0.6), P(4, 3), P(0, 3)])).toEqual([])
    expect(jogs([P(0, 0), P(2, 0), P(2.1, -0.08), P(4, -0.08), P(4, 3), P(0, 3)])).toEqual([])
  })

  it('reads a ring with repeated points as without them', () => {
    const ring = grow([P(0, 0), P(2, 0), P(4, 0), P(4, 4), P(0, 4)], (i) => (i === 0 ? 0.077 : 0))
    expect(jogs(ring.flatMap((p) => [p, { ...p }]))).toEqual(jogs(ring))
  })

  it('does not count a jog the floor was drawn with: only one the drawing added', () => {
    const own = [P(0, 0), P(2, 0), P(2, -0.1), P(4, -0.1), P(4, 3), P(0, 3)]
    expect(outlineSteps('floor:a', own, own)).toEqual([])
    const drawn = grow(own, () => 0.077)
    expect(outlineSteps('floor:a', drawn, own)).toEqual([])
    const stepped = grow([P(0, 0), P(2, 0), P(4, 0), P(4, 3), P(0, 3)], (i) => (i === 0 ? 0.077 : 0))
    const found = outlineSteps('floor:b', stepped, [P(0, 0), P(4, 0), P(4, 3), P(0, 3)])
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ part: 'floor:b' })
  })
})
