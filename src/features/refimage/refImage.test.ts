import { describe, expect, it } from 'vitest'
import { clampOpacity, defaultPlacement, fitSize, imageKey, isAcceptedType, placementPatch, rescale } from './refImage'

describe('fitSize', () => {
  it('keeps the longer side at most 4096 px, the other by the same factor', () => {
    expect(fitSize(8000, 2000)).toEqual({ width: 4096, height: 1024 })
    expect(fitSize(2000, 8000)).toEqual({ width: 1024, height: 4096 })
  })
  it('leaves a picture that fits as it is, exact 4096 included', () => {
    expect(fitSize(1000, 500)).toEqual({ width: 1000, height: 500 })
    expect(fitSize(4096, 4096)).toEqual({ width: 4096, height: 4096 })
  })
})

describe('defaultPlacement', () => {
  it('centres the picture and makes its longer side 20 m', () => {
    const p = defaultPlacement(800, 400)
    expect(p).toMatchObject({ x: 0, z: 0, turn: 0, locked: false, hidden: false, opacity: 0.5 })
    expect(p.metresPerPixel * 800).toBeCloseTo(20)
  })
})

describe('rescale', () => {
  const start = { ...defaultPlacement(100, 50), x: 0, z: 0 }
  it('doubles the metres per pixel for two points 5 m apart that are typed as 10 m, keeping the midpoint', () => {
    const next = rescale(start, { x: 0, z: 0 }, { x: 5, z: 0 }, 10)!
    expect(next.metresPerPixel).toBeCloseTo(start.metresPerPixel * 2)
    // The midpoint (2.5, 0) stays put: the centre moves away from it by the same factor.
    expect(next.x).toBeCloseTo(-2.5)
    expect(next.z).toBeCloseTo(0)
  })
  it('leaves the scale alone when the typed distance is the measured one', () => {
    const next = rescale(start, { x: 0, z: 0 }, { x: 3, z: 4 }, 5)!
    expect(next).toEqual(start)
  })
  it('refuses a distance of 0, a negative or not a number', () => {
    expect(rescale(start, { x: 0, z: 0 }, { x: 5, z: 0 }, 0)).toBeNull()
    expect(rescale(start, { x: 0, z: 0 }, { x: 5, z: 0 }, -3)).toBeNull()
    expect(rescale(start, { x: 0, z: 0 }, { x: 5, z: 0 }, Number.NaN)).toBeNull()
  })
  it('refuses two points closer than 0.01 m', () => {
    expect(rescale(start, { x: 0, z: 0 }, { x: 0.005, z: 0 }, 1)).toBeNull()
  })
})

describe('placementPatch', () => {
  const free = defaultPlacement(100, 100)
  it('applies moves, turns and scale when not locked', () => {
    expect(placementPatch(free, { x: 3, z: -1, turn: 90, metresPerPixel: 0.5 })).toEqual({ x: 3, z: -1, turn: 90, metresPerPixel: 0.5 })
  })
  it('lets only lock, hide and opacity through when locked', () => {
    const locked = { ...free, locked: true }
    expect(placementPatch(locked, { x: 3, turn: 90, metresPerPixel: 0.5, opacity: 0.8, hidden: true })).toEqual({ opacity: 0.8, hidden: true })
  })
  it('drops bad numbers', () => {
    expect(placementPatch(free, { x: Number.NaN, metresPerPixel: 0, opacity: Number.NaN })).toEqual({})
  })
})

describe('small rules', () => {
  it('clamps opacity to 0.1 to 1', () => {
    expect(clampOpacity(0.02)).toBe(0.1)
    expect(clampOpacity(3)).toBe(1)
  })
  it('takes only PNG and JPEG', () => {
    expect(isAcceptedType('image/png')).toBe(true)
    expect(isAcceptedType('image/jpeg')).toBe(true)
    expect(isAcceptedType('image/gif')).toBe(false)
    expect(isAcceptedType('application/pdf')).toBe(false)
  })
  it('keys a picture by project and level', () => {
    expect(imageKey('house', 'L1')).toBe('house:L1')
  })
})
