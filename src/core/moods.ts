// v51 (SPEC v51 rules 4 to 7): the light moods. A mood is an hour worked out from the day and the place; Overcast is
// weather, and goes with any hour. Pure: sunSettings.ts keeps the ones picked.
import { sunDirection, sunPosition, solarMoment } from './sun'

export type Mood = 'noon' | 'golden' | 'night'
export type Weather = 'clear' | 'overcast'

const NOON = 12
const QUARTER = 0.25
/** the sun's height at Golden hour, degrees */
const GOLDEN_AT = 8
/** the sun this far under the horizon is night: the sky holds none of its light any more */
export const NIGHT_AT = -12
/** under this the day is over: picking Overcast then takes it to noon */
const DARK_AT = -4

const heightAt = (day: number, hour: number, latitude: number) => sunPosition(solarMoment(day, hour), latitude, 0).elevation
/** the quarter hours from noon to midnight */
const EVENING = Array.from({ length: (24 - NOON) / QUARTER + 1 }, (_, i) => NOON + i * QUARTER)

/** The hour a mood is at, on this day at this latitude (rule 4). */
export function moodHour(mood: Mood, day: number, latitude: number): number {
  if (mood === 'noon') return NOON
  if (mood === 'night') return EVENING.find((hour) => heightAt(day, hour, latitude) <= NIGHT_AT) ?? 24
  if (heightAt(day, NOON, latitude) < GOLDEN_AT) return NOON
  const off = (hour: number) => Math.abs(heightAt(day, hour, latitude) - GOLDEN_AT)
  return EVENING.reduce((best, hour) => (off(hour) < off(best) ? hour : best))
}

/** Whether the day is over at this hour: too dark for an overcast day. */
export const isDark = (day: number, hour: number, latitude: number): boolean => heightAt(day, hour, latitude) < DARK_AT

export interface SkyNow {
  /** the sun's height, degrees */
  elevation: number
  /** a unit vector toward it */
  toSun: [number, number, number]
}

/**
 * Where the sun is taken to stand. Night, once picked, is drawn as night even where the sun never sinks that far
 * (rule 4), so it is taken lower there.
 */
export function skyNow(day: number, hour: number, mood: Mood | null, site: { latitude: number; north: number }): SkyNow {
  const sun = sunPosition(solarMoment(day, hour), site.latitude, 0)
  const elevation = mood === 'night' ? Math.min(sun.elevation, NIGHT_AT) : sun.elevation
  return { elevation, toSun: sunDirection(sun.azimuth, elevation, site.north) }
}
