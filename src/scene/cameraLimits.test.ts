// v23 (SPEC v23 S3): the camera's limits, with and without a street round the lot.
import { describe, expect, it } from 'vitest'
import type { StreetContext } from '../core/types'
import { planMaxWidth, planZoomLimits } from './camera/framing'
import { clampTarget } from './cameraMove'
import { maxDistance } from './cameraView'

const context: StreetContext = { streets: ['top', 'right'], seed: 3, wind: 90 }
const alone = (side: number) => ({ lot: { w: side, d: side }, site: { latitude: 0, north: 0 } })
const inStreet = (side: number) => ({ lot: { w: side, d: side }, site: { latitude: 0, north: 0, context } })

describe('without a context, the limits are as before', () => {
  it.each([
    [10, 60, 120, 5],
    [24, 60, 120, 12],
    [60, 150, 300, 30],
  ])('lot %i m: orbit %i m, Plan %i m, target on the lot', (side, orbit, plan, half) => {
    for (const doc of [alone(side), { lot: { w: side, d: side } }]) {
      expect(maxDistance(doc)).toBe(orbit)
      expect(planMaxWidth(doc)).toBe(plan)
      expect(planZoomLimits(1200, doc)).toEqual([1200 / plan, 1200 / 4])
      expect(clampTarget(doc, 500, -500)).toEqual({ x: half, z: -half })
      expect(clampTarget(doc, 1, -2)).toEqual({ x: 1, z: -2 })
    }
  })
})

describe('with a context, the limits are the extent', () => {
  it('a 120 m extent: orbit 180 m, Plan 144 m', () => {
    expect(maxDistance(inStreet(60))).toBe(180)
    expect(planMaxWidth(inStreet(60))).toBe(144)
    expect(clampTarget(inStreet(60), 500, -500)).toEqual({ x: 60, z: -60 })
  })

  it('a 24 m lot: the 92 m extent', () => {
    expect(maxDistance(inStreet(24))).toBe(180)
    expect(planMaxWidth(inStreet(24))).toBeCloseTo(110.4, 9)
    expect(clampTarget(inStreet(24), 40, -500)).toEqual({ x: 40, z: -46 })
  })

  it('a 10 m lot: the orbit backs off past the lot, under the cap', () => {
    // extent 78 m: 60 x 78 / 24 = 195, held to 180
    expect(maxDistance(inStreet(10))).toBe(180)
    expect(planMaxWidth(inStreet(10))).toBeCloseTo(93.6, 9)
  })
})
