// v23 (SPEC v23 D1): the sun's rise and set bearings, and the plan direction of a compass bearing.
import { describe, expect, it } from 'vitest'
import { sunDirection } from '../../core/sun'
import { compassName, DECEMBER_SOLSTICE, EQUINOX, JUNE_SOLSTICE, planDirection, sunriseSunset } from './bearings'

describe('sunriseSunset', () => {
  it('puts the equinox sun due east and due west on the equator', () => {
    const day = sunriseSunset(0, EQUINOX)
    expect(day).not.toBeNull()
    expect(Math.abs(day!.sunrise - 90)).toBeLessThan(1)
    expect(Math.abs(day!.sunset - 270)).toBeLessThan(1)
  })

  it('rises north of east in June and south of east in December at latitude 35', () => {
    const june = sunriseSunset(35, JUNE_SOLSTICE)!
    const december = sunriseSunset(35, DECEMBER_SOLSTICE)!
    expect(june.sunrise).toBeLessThan(90)
    expect(Math.abs(june.sunrise - 60)).toBeLessThan(2)
    expect(december.sunrise).toBeGreaterThan(90)
    expect(Math.abs(december.sunrise - 118)).toBeLessThan(2)
  })

  it('sets at the mirror of its rising, a little under 1.5 degrees either way', () => {
    for (const day of [JUNE_SOLSTICE, EQUINOX, DECEMBER_SOLSTICE]) {
      const { sunrise, sunset } = sunriseSunset(35, day)!
      expect(Math.abs(sunset - (360 - sunrise))).toBeLessThan(1.5)
    }
  })

  it('is null where the sun does not rise or set (polar day at latitude 70 in June)', () => {
    expect(sunriseSunset(70, JUNE_SOLSTICE)).toBeNull()
  })
})

describe('planDirection', () => {
  it('is the sun direction at elevation 0 for the same bearing and north', () => {
    for (const [bearing, north] of [
      [0, 0],
      [60, 0],
      [225, 30],
      [300, -20],
    ] as const) {
      const [x, z] = planDirection(bearing, north)
      const [sx, , sz] = sunDirection(bearing, 0, north)
      expect(x).toBeCloseTo(sx, 12)
      expect(z).toBeCloseTo(sz, 12)
    }
  })

  it('points north up the plan (-z) when the site north is 0', () => {
    const [x, z] = planDirection(0, 0)
    expect(x).toBeCloseTo(0, 12)
    expect(z).toBeCloseTo(-1, 12)
  })
})

describe('compassName', () => {
  it('names 8 and 16 points', () => {
    expect(compassName(225, 8)).toBe('SW')
    expect(compassName(60, 16)).toBe('ENE')
    expect(compassName(359, 8)).toBe('N')
    expect(compassName(-45, 8)).toBe('NW')
  })
})
