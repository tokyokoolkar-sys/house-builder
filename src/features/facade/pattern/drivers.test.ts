import { describe, expect, it } from 'vitest'
import type { FacadeDriver, FacadeEase, FacadeRule } from '../../../core/types'
import { driverValue, ease, type DriverFace } from './drivers'
import { valueNoise } from './noise'
import { applyRules } from './rules'

const face: DriverFace = { length: 4, height: 3, openings: [] }
const image = (bytes: number[], width: number, height: number): FacadeDriver => ({ kind: 'image', data: btoa(String.fromCharCode(...bytes)), width, height })

describe('ease (SPEC v36 rule 2)', () => {
  it.each<[FacadeEase, number, number, number]>([
    ['linear', 0, 0.5, 1],
    ['in', 0, 0.25, 1],
    ['out', 0, 0.75, 1],
    ['inOut', 0, 0.5, 1],
    ['step', 0, 1, 1],
  ])('%s at 0, 0.5 and 1', (kind, at0, atHalf, at1) => {
    expect([ease(kind, 0), ease(kind, 0.5), ease(kind, 1)]).toEqual([at0, atHalf, at1])
  })

  it('pulls t into 0..1 first', () => {
    expect([ease('linear', -2), ease('in', 3), ease('linear', Number.NaN)]).toEqual([0, 1, 0])
  })
})

describe('driverValue (SPEC v36 rule 2)', () => {
  it('constant: its value, held in 0..1', () => {
    expect(driverValue({ kind: 'constant', value: 0.3 }, 1, 1, face)).toBe(0.3)
    expect(driverValue({ kind: 'constant', value: 4 }, 1, 1, face)).toBe(1)
  })

  it('wave: a half at its start, 1 at its peak a quarter length on, 0 at its trough', () => {
    const wave: FacadeDriver = { kind: 'wave', direction: 0, length: 4, phase: 0 }
    expect(driverValue(wave, 0, 0, face)).toBeCloseTo(0.5, 9)
    expect(driverValue(wave, 1, 2, face)).toBeCloseTo(1, 9)
    expect(driverValue(wave, 3, 0, face)).toBeCloseTo(0, 9)
    // Running up the face (90°), the same along y; a quarter phase moves the peak to the start.
    expect(driverValue({ ...wave, direction: 90 }, 0, 1, face)).toBeCloseTo(1, 9)
    expect(driverValue({ ...wave, phase: 0.25 }, 0, 0, face)).toBeCloseTo(1, 9)
  })

  it('wave: a zero length is guarded', () => {
    const value = driverValue({ kind: 'wave', direction: 0, length: 0, phase: 0 }, 1.234, 0, face)
    expect(Number.isFinite(value) && value >= 0 && value <= 1).toBe(true)
  })

  it('point: 1 on it, falling to 0 at its radius and beyond', () => {
    const point: FacadeDriver = { kind: 'point', x: 2, y: 1, radius: 1 }
    expect(driverValue(point, 2, 1, face)).toBe(1)
    expect(driverValue(point, 2.5, 1, face)).toBeCloseTo(0.5, 9)
    expect(driverValue(point, 3, 1, face)).toBe(0)
    expect(driverValue(point, 3.5, 2, face)).toBe(0)
    // A radius of 0 is guarded: 1 on the point, 0 off it.
    expect(driverValue({ ...point, radius: 0 }, 2, 1, face)).toBe(1)
    expect(driverValue({ ...point, radius: 0 }, 2.5, 1, face)).toBe(0)
  })

  it('curve: by the distance to its polyline; an empty one gives 0', () => {
    const curve: FacadeDriver = { kind: 'curve', points: [{ x: 0, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 3 }], radius: 0.5 }
    expect(driverValue(curve, 1, 1, face)).toBe(1)
    expect(driverValue(curve, 1, 1.25, face)).toBeCloseTo(0.5, 9)
    expect(driverValue(curve, 2.25, 2, face)).toBeCloseTo(0.5, 9)
    expect(driverValue(curve, 3.5, 0, face)).toBe(0)
    expect(driverValue({ ...curve, points: [] }, 1, 1, face)).toBe(0)
  })

  it('height: 0 at the bottom of the face, 1 at its top; the band’s when there is one', () => {
    expect(driverValue({ kind: 'height' }, 1, 0, face)).toBe(0)
    expect(driverValue({ kind: 'height' }, 1, 3, face)).toBe(1)
    expect(driverValue({ kind: 'height' }, 1, 1.5, face)).toBe(0.5)
    const banded: DriverFace = { ...face, band: { x0: 0, x1: 4, y0: 1, y1: 2 } }
    expect(driverValue({ kind: 'height' }, 1, 1, banded)).toBe(0)
    expect(driverValue({ kind: 'height' }, 1, 2, banded)).toBe(1)
  })

  it('openings: 1 at a clear rectangle, 0 at its radius beyond it', () => {
    const withHole: DriverFace = { ...face, openings: [{ x0: 1, y0: 1, x1: 2, y1: 2 }] }
    const near: FacadeDriver = { kind: 'openings', radius: 0.5 }
    expect(driverValue(near, 1.5, 1.5, withHole)).toBe(1)
    // The clear rectangle reaches 2.05; 0.25 beyond it is half the radius.
    expect(driverValue(near, 2.05, 1.5, withHole)).toBe(1)
    expect(driverValue(near, 2.3, 1.5, withHole)).toBeCloseTo(0.5, 9)
    expect(driverValue(near, 2.55, 1.5, withHole)).toBe(0)
    expect(driverValue(near, 1.5, 1.5, face)).toBe(0)
  })

  it('image: stretched over the face, its first row at the top, white = 1', () => {
    // Top row: black, white; bottom row: 255 · 0.5 and 255 · 0.25 (rounded).
    const picture = image([0, 255, 128, 64], 2, 2)
    expect(driverValue(picture, 0, 3, face)).toBe(0)
    expect(driverValue(picture, 4, 3, face)).toBe(1)
    expect(driverValue(picture, 0, 0, face)).toBeCloseTo(128 / 255, 9)
    expect(driverValue(picture, 4, 0, face)).toBeCloseTo(64 / 255, 9)
    // Bilinear between the pixels' centres: the middle is their mean.
    expect(driverValue(picture, 2, 1.5, face)).toBeCloseTo((0 + 255 + 128 + 64) / 4 / 255, 9)
  })

  it('image: over the band when there is one; a 1 × 1 image is its one grey; bad data gives 0', () => {
    const banded: DriverFace = { ...face, band: { x0: 1, x1: 2, y0: 0, y1: 1 } }
    const picture = image([0, 255], 2, 1)
    expect(driverValue(picture, 1, 0.5, banded)).toBe(0)
    expect(driverValue(picture, 2, 0.5, banded)).toBe(1)
    expect(driverValue(image([51], 1, 1), 3.3, 0.2, face)).toBeCloseTo(0.2, 9)
    expect(driverValue(image([1, 2, 3], 2, 2), 1, 1, face)).toBe(0)
  })

  it('noise: the same for a seed, another for another seed, always in 0..1', () => {
    const at = (seed: number) => Array.from({ length: 50 }, (_, i) => driverValue({ kind: 'noise', scale: 0.5, seed }, i * 0.37, i * 0.11, face))
    expect(at(7)).toEqual(at(7))
    expect(at(7)).not.toEqual(at(8))
    for (const value of [...at(7), ...at(-3)]) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }
  })

  it('noise: smooth, close points have close values', () => {
    for (let i = 0; i < 20; i++) expect(Math.abs(valueNoise(i * 0.31, 1.7, 4) - valueNoise(i * 0.31 + 1e-4, 1.7, 4))).toBeLessThan(1e-3)
  })
})

describe('applyRules (SPEC v36 rule 2)', () => {
  const rule = (property: FacadeRule['property'], value: number, min: number, max: number): FacadeRule => ({ property, driver: { kind: 'constant', value }, min, max, ease: 'linear' })

  it('no rules leave the copy as it is', () => {
    expect(applyRules([], 1, 1, face)).toEqual({ push: 0, turn: 0, tilt: 0, scale: 1, shade: 0, open: null, omit: false })
  })

  it('maps the eased value between min and max', () => {
    expect(applyRules([{ ...rule('push', 0.5, 0, 0.2), ease: 'in' }], 1, 1, face).push).toBeCloseTo(0.05, 9)
  })

  it('two rules on one property add; sizes add their change from 1', () => {
    expect(applyRules([rule('push', 1, 0, 0.05), rule('push', 1, 0, 0.02)], 1, 1, face).push).toBeCloseTo(0.07, 9)
    expect(applyRules([rule('size', 1, 1, 1.2), rule('size', 1, 1, 1.1)], 1, 1, face).scale).toBeCloseTo(1.3, 9)
    expect(applyRules([rule('open', 1, 0, 0.3), rule('open', 1, 0, 0.2)], 1, 1, face).open).toBeCloseTo(0.5, 9)
  })

  it('either omit drops the copy', () => {
    expect(applyRules([rule('omit', 0, 0, 1), rule('omit', 0.7, 0, 1)], 1, 1, face).omit).toBe(true)
    expect(applyRules([rule('omit', 0.2, 0, 1)], 1, 1, face).omit).toBe(false)
  })

  it('holds each sum within its property’s limits', () => {
    const result = applyRules([rule('turn', 1, 0, 90), rule('turn', 1, 0, 90), rule('shade', 1, 0, 1), rule('shade', 1, 0, 1)], 1, 1, face)
    expect(result.turn).toBe(90)
    expect(result.shade).toBe(1)
  })
})
