import { describe, expect, it } from 'vitest'
import { snapToGrid, snapToPoints } from './snap'
import { clampToLot } from './lot'
import { LOT_DEFAULT } from './constants'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

describe('snapToGrid', () => {
  it('rounds x and z to the step', () => {
    expect(snapToGrid({ x: 1.4, z: -2.6 }, 1)).toEqual({ x: 1, z: -3 })
    expect(snapToGrid({ x: 1.3, z: -0.8 }, 0.5)).toEqual({ x: 1.5, z: -1 })
  })

  it('keeps lot boundary values and never returns -0', () => {
    expect(snapToGrid({ x: 12, z: -12 }, 1)).toEqual({ x: 12, z: -12 })
    expect(Object.is(snapToGrid({ x: -0.2, z: 0 }, 1).x, 0)).toBe(true)
  })
})

describe('snapToPoints', () => {
  const points = [{ x: 0, z: 0 }, { x: 0.4, z: 0 }]

  it('returns the nearest point within the radius', () => {
    expect(snapToPoints({ x: 0.25, z: 0 }, points)).toEqual({ x: 0.4, z: 0 })
  })

  it('includes a point exactly on the radius', () => {
    expect(snapToPoints({ x: -0.3, z: 0 }, points)).toEqual({ x: 0, z: 0 })
  })

  it('returns null beyond the radius or with no points', () => {
    expect(snapToPoints({ x: -0.31, z: 0 }, points)).toBeNull()
    expect(snapToPoints({ x: 0, z: 0 }, [])).toBeNull()
  })

  it('returns a copy, so the caller cannot move the source point', () => {
    expect(snapToPoints({ x: 0, z: 0 }, points)).not.toBe(points[0])
  })
})

describe('clampToLot', () => {
  it('leaves exactly 12 and -12 alone', () => {
    expect(clampToLot(LOT24, { x: 12, z: -12 })).toEqual({ x: 12, z: -12 })
  })

  it('pulls values beyond the lot back to its edge', () => {
    expect(clampToLot(LOT24, { x: 12.001, z: -40 })).toEqual({ x: 12, z: -12 })
  })
})
