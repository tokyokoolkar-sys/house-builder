import { describe, expect, it } from 'vitest'
import { distance, isSimplePolygon, pointAlong, signedArea } from './geometry'

const p = (x: number, z: number) => ({ x, z })
const square = [p(0, 0), p(2, 0), p(2, 2), p(0, 2)]

describe('geometry', () => {
  it('measures distance and walks along a segment in metres', () => {
    expect(distance(p(0, 0), p(3, 4))).toBe(5)
    expect(pointAlong(p(0, 0), p(10, 0), 2.5)).toEqual(p(2.5, 0))
  })

  it('gives the area with its sign following the winding', () => {
    expect(signedArea(square)).toBe(4)
    expect(signedArea([...square].reverse())).toBe(-4)
  })

  it('accepts convex and concave outlines', () => {
    expect(isSimplePolygon(square)).toBe(true)
    expect(isSimplePolygon([p(0, 0), p(4, 0), p(4, 4), p(2, 1), p(0, 4)])).toBe(true)
  })

  it('rejects fewer than 3 nodes, zero area and repeated nodes', () => {
    expect(isSimplePolygon([p(0, 0), p(1, 0)])).toBe(false)
    expect(isSimplePolygon([p(0, 0), p(1, 0), p(2, 0)])).toBe(false)
    expect(isSimplePolygon([p(0, 0), p(0, 0), p(2, 0), p(2, 2)])).toBe(false)
  })

  it('rejects an outline that crosses or touches itself', () => {
    expect(isSimplePolygon([p(0, 0), p(2, 2), p(2, 0), p(0, 2)])).toBe(false)
    expect(isSimplePolygon([p(0, 0), p(4, 0), p(4, 4), p(2, 0), p(0, 4)])).toBe(false)
  })

  it('rejects an edge that doubles back over the previous one', () => {
    expect(isSimplePolygon([p(0, 0), p(4, 0), p(2, 0), p(2, 2)])).toBe(false)
  })
})
