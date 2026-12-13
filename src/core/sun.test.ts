// The sun's position (SPEC v21 21c, C1).
import { describe, expect, it } from 'vitest'
import { solarMoment, sunDirection, sunPosition } from './sun'

const EQUINOX = Date.UTC(2026, 2, 20)
const SOLSTICE = Date.UTC(2026, 5, 21)

/** The highest the sun gets on this day at longitude 0: its noon, found by stepping a minute at a time. */
function noonElevation(dayStart: number, latitude: number): number {
  let best = -90
  for (let minute = 0; minute < 1440; minute++) best = Math.max(best, sunPosition(dayStart + minute * 60_000, latitude, 0).elevation)
  return best
}

describe('sunPosition', () => {
  it("matches NREL's SPA test case (spa_tester.c) within half a degree", () => {
    // 2003-10-17 12:30:30 at UTC-7
    const sun = sunPosition(Date.UTC(2003, 9, 17, 19, 30, 30), 39.742476, -105.1786)
    expect(Math.abs(sun.elevation - (90 - 50.111622))).toBeLessThan(0.5)
    expect(Math.abs(sun.azimuth - 194.340241)).toBeLessThan(0.5)
  })

  it.each([0, 35, -35, 60])('stands 90 minus the latitude high at an equinox noon (latitude %d)', (latitude) => {
    expect(Math.abs(noonElevation(EQUINOX, latitude) - (90 - Math.abs(latitude)))).toBeLessThan(0.6)
  })

  it('rises due east at an equinox, within 2 degrees (latitude 35)', () => {
    let minute = 0
    while (sunPosition(EQUINOX + (minute + 1) * 60_000, 35, 0).elevation < 0) minute++
    const rising = sunPosition(EQUINOX + (minute + 1) * 60_000, 35, 0)
    expect(Math.abs(rising.azimuth - 90)).toBeLessThan(2)
    expect(minute).toBeGreaterThan(300)
    expect(minute).toBeLessThan(420)
  })

  it('is overhead at the June solstice noon on the Tropic of Cancer, within 0.6', () => {
    expect(Math.abs(noonElevation(SOLSTICE, 23.44) - 90)).toBeLessThan(0.6)
  })

  it('keeps the azimuth in [0, 360)', () => {
    for (let hour = 0; hour < 24; hour += 0.5) {
      const { azimuth } = sunPosition(EQUINOX + hour * 3_600_000, 35, 0)
      expect(azimuth).toBeGreaterThanOrEqual(0)
      expect(azimuth).toBeLessThan(360)
    }
  })
})

describe('sunDirection (SPEC C3)', () => {
  const near = (a: number[], b: number[]) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 9))

  it('points south (+z) for a sun due south on the horizon, north 0', () => {
    near(sunDirection(180, 0, 0), [0, 0, 1])
  })

  it('points north to -z and east to +x with north 0, straight up at elevation 90', () => {
    near(sunDirection(0, 0, 0), [0, 0, -1])
    near(sunDirection(90, 0, 0), [1, 0, 0])
    near(sunDirection(123, 90, 0), [0, 1, 0])
  })

  it('turns north to +x with north 90, and east to +z', () => {
    near(sunDirection(0, 0, 90), [1, 0, 0])
    near(sunDirection(90, 0, 90), [0, 0, 1])
  })

  it('is a unit vector', () => {
    const [x, y, z] = sunDirection(237, 40, 30)
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 12)
  })
})

describe('solarMoment', () => {
  it('counts day 1 from 1 January and the hour in UTC', () => {
    expect(solarMoment(1, 0)).toBe(Date.UTC(2026, 0, 1))
    expect(solarMoment(79, 12.5)).toBe(Date.UTC(2026, 2, 20, 12, 30))
  })
})
