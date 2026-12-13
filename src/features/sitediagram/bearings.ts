// v23 (SPEC v23 D1): the sun's rise and set bearings for the site diagram, from the existing solar code. A compass
// bearing is degrees from TRUE north toward east, as core/sun's azimuth is; the site's north turns it onto the plan
// (core/sun sunDirection), so only the sun's own bearings here know nothing of the site's north.
import { solarMoment, sunPosition, sunDirection } from '../../core/sun'

/** The days the diagram marks (the day of the year, 1..365, as core/sunSettings counts them). */
export const JUNE_SOLSTICE = 172
export const EQUINOX = 80
export const DECEMBER_SOLSTICE = 355

const STEP_HOURS = 0.25
/** the rising or setting found when the sun's height is within this many degrees of the horizon: 0.1 degree of sky */
const HORIZON_TOLERANCE = 0.05
const HOURS = 24
const DAY_STEPS = HOURS / STEP_HOURS

export interface RiseSet {
  /** degrees from true north toward east, [0, 360) */
  sunrise: number
  sunset: number
}

const elevationAt = (day: number, hour: number, latitude: number): number => sunPosition(solarMoment(day, hour), latitude, 0).elevation

/** The hour (local solar time) where the sun's height crosses the horizon between lo and hi; they differ in sign. */
function crossing(day: number, latitude: number, lo: number, hi: number): number {
  const rising = elevationAt(day, hi, latitude) >= 0
  let a = lo
  let b = hi
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2
    const height = elevationAt(day, mid, latitude)
    if (Math.abs(height) < HORIZON_TOLERANCE) return mid
    if ((height >= 0) === rising) b = mid
    else a = mid
  }
  return (a + b) / 2
}

/**
 * The compass bearings of sunrise and sunset on a day at a latitude: found by scanning the day for the sun's height
 * crossing the horizon, then bisecting to 0.1 degree of height. Null where the sun does not rise or set that day (polar
 * day or night; the app's latitudes never reach it).
 */
export function sunriseSunset(latitude: number, day: number): RiseSet | null {
  let sunrise: number | null = null
  let sunset: number | null = null
  for (let i = 0; i < DAY_STEPS; i++) {
    const from = i * STEP_HOURS
    const to = from + STEP_HOURS
    const before = elevationAt(day, from, latitude)
    const after = elevationAt(day, to, latitude)
    if (sunrise === null && before < 0 && after >= 0) sunrise = crossing(day, latitude, from, to)
    if (sunset === null && before >= 0 && after < 0) sunset = crossing(day, latitude, from, to)
  }
  const bearing = (hour: number) => sunPosition(solarMoment(day, hour), latitude, 0).azimuth
  if (sunrise === null || sunset === null) return null
  return { sunrise: bearing(sunrise), sunset: bearing(sunset) }
}

/** The unit vector [x, z] in plan (scene x and z) for a true compass bearing, turned by the site's north. */
export function planDirection(compassBearing: number, north: number): [number, number] {
  const [x, , z] = sunDirection(compassBearing, 0, north)
  return [x, z]
}

const POINTS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const POINTS_16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

/** A compass bearing as a point of the compass: "SW" (8 points) or "ENE" (16 points). */
export function compassName(bearing: number, points: 8 | 16 = 8): string {
  const names = points === 8 ? POINTS_8 : POINTS_16
  const step = 360 / names.length
  return names[Math.round((((bearing % 360) + 360) % 360) / step) % names.length]
}
