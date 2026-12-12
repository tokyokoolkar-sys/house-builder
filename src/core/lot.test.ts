import { describe, expect, it } from 'vitest'
import { LOT_DEFAULT, LOT_MAX, LOT_MIN } from './constants'
import { emptyDoc } from './doc'
import { ceilToLotStep, clampLotSide, clampToLot, lotHalf, lotOf, lotReach, lotSpan, lotSquare, onLot } from './lot'

const lot = (w: number, d: number) => ({ lot: { w, d } })

describe('the lot in the doc (SPEC v19 rule 4)', () => {
  it('is 24 × 24 in a new house', () => {
    expect(emptyDoc().lot).toEqual({ w: 24, d: 24 })
    expect(LOT_DEFAULT).toBe(24)
  })

  it('is read from the doc, and is the 24 m lot when a hand-built doc has none', () => {
    expect(lotOf(lot(40, 30))).toEqual({ w: 40, d: 30 })
    expect(lotOf({} as never)).toEqual({ w: 24, d: 24 })
  })

  it('spans half its size each way from the centre', () => {
    expect(lotHalf(lot(40, 30))).toEqual({ x: 20, z: 15 })
    expect(lotSpan(lot(40, 30))).toBe(40)
    expect(lotReach(lot(24, 24))).toBeCloseTo(Math.hypot(12, 12), 12)
  })

  it('holds its edge, and nothing past it', () => {
    const l = lot(40, 30)
    expect(onLot(l, { x: 20, z: -15 })).toBe(true)
    expect(onLot(l, { x: 20.01, z: 0 })).toBe(false)
    expect(onLot(l, { x: 0, z: 15.01 })).toBe(false)
    expect(onLot(l, { x: 0, z: 15.4 }, 0.5)).toBe(true)
    expect(onLot(emptyDoc(), { x: 12, z: -12 })).toBe(true)
    expect(onLot(emptyDoc(), { x: 12.01, z: 0 })).toBe(false)
  })

  it('clamps each axis to its own half', () => {
    expect(clampToLot(lot(40, 30), { x: 25, z: -40 })).toEqual({ x: 20, z: -15 })
    expect(clampToLot(lot(40, 30), { x: 3, z: 4 })).toEqual({ x: 3, z: 4 })
  })

  it('outlines the lot as the bands are drawn, from (-x, -z)', () => {
    expect(lotSquare(lot(40, 30))).toEqual([
      { x: -20, z: -15 },
      { x: 20, z: -15 },
      { x: 20, z: 15 },
      { x: -20, z: 15 },
    ])
  })

  it('rounds sides up to the half metre and keeps them in 10..60', () => {
    expect(ceilToLotStep(20)).toBe(20)
    expect(ceilToLotStep(20.0000000001)).toBe(20)
    expect(ceilToLotStep(20.1)).toBe(20.5)
    expect(clampLotSide(5)).toBe(LOT_MIN)
    expect(clampLotSide(100)).toBe(LOT_MAX)
    expect(clampLotSide(12, 20)).toBe(20)
    expect(clampLotSide(12, 80)).toBe(LOT_MAX)
  })
})
