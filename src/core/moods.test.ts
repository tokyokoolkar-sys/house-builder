// v51: the hours of the light moods (SPEC v51 rule 4) and where the sun is taken to stand.
import { describe, expect, it } from 'vitest'
import { isDark, moodHour, NIGHT_AT, skyNow } from './moods'
import { solarMoment, sunPosition } from './sun'

const height = (day: number, hour: number, latitude: number) => sunPosition(solarMoment(day, hour), latitude, 0).elevation
const PLACES = [-66, -35, 0, 35, 51, 66]
const DAYS = [1, 83, 172, 266, 355]
const everywhere = PLACES.flatMap((latitude) => DAYS.map((day) => [latitude, day] as const))

describe("a mood's hour", () => {
  it.each(everywhere)('is a quarter hour from noon to midnight at latitude %d on day %d', (latitude, day) => {
    for (const mood of ['noon', 'golden', 'night'] as const) {
      const hour = moodHour(mood, day, latitude)
      expect(hour * 4).toBe(Math.round(hour * 4))
      expect(hour).toBeGreaterThanOrEqual(12)
      expect(hour).toBeLessThanOrEqual(24)
    }
    expect(moodHour('noon', day, latitude)).toBe(12)
  })

  it.each(everywhere)('Golden hour has the sun nearest 8 degrees of any quarter hour, or is noon where it never climbs so high (%d, day %d)', (latitude, day) => {
    const hour = moodHour('golden', day, latitude)
    if (height(day, 12, latitude) < 8) {
      expect(hour).toBe(12)
      return
    }
    const off = Math.abs(height(day, hour, latitude) - 8)
    for (let other = 12; other <= 24; other += 0.25) expect(off).toBeLessThanOrEqual(Math.abs(height(day, other, latitude) - 8) + 1e-9)
  })

  it.each(everywhere)('Night is the first quarter hour with the sun 12 degrees down, or midnight where it never is (%d, day %d)', (latitude, day) => {
    const hour = moodHour('night', day, latitude)
    if (height(day, 24, latitude) > NIGHT_AT) {
      expect(hour).toBe(24)
      return
    }
    expect(height(day, hour, latitude)).toBeLessThanOrEqual(NIGHT_AT)
    expect(height(day, hour - 0.25, latitude)).toBeGreaterThan(NIGHT_AT)
  })

  it('has both odd cases among these places, or the two tests above prove little', () => {
    expect(everywhere.some(([latitude, day]) => height(day, 12, latitude) < 8)).toBe(true)
    expect(everywhere.some(([latitude, day]) => height(day, 24, latitude) > NIGHT_AT)).toBe(true)
  })
})

describe('where the sun is taken to stand', () => {
  const north = { latitude: 66, north: 20 }

  it('is where it is, whatever mood is picked by day', () => {
    const own = skyNow(83, 14.75, null, north)
    expect(own.elevation).toBeCloseTo(height(83, 14.75, 66), 9)
    expect(skyNow(83, 14.75, 'noon', north)).toEqual(own)
    expect(Math.hypot(...own.toSun)).toBeCloseTo(1, 9)
  })

  it('is low enough for night once Night is picked, even in a far north summer', () => {
    expect(height(172, 24, 66)).toBeGreaterThan(-12)
    expect(skyNow(172, 24, 'night', north).elevation).toBe(NIGHT_AT)
    expect(skyNow(172, 24, 'night', north).toSun[1]).toBeCloseTo(Math.sin((NIGHT_AT * Math.PI) / 180), 9)
    // Only once it is picked: the same hour by the slider is the light night it is there.
    expect(skyNow(172, 24, null, north).elevation).toBeGreaterThan(-12)
  })

  it('knows a day that is over', () => {
    expect(isDark(83, 12, 35)).toBe(false)
    expect(isDark(83, 21, 35)).toBe(true)
  })
})
