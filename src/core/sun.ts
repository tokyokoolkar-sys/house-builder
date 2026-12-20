// The sun's place in the sky (SPEC v21 21c, C1): NOAA's solar position equations (the ones in its solar calculator
// spreadsheet, after Meeus), good to a small fraction of a degree for the centuries around 2000. No atmospheric
// refraction: the sun is drawn where it geometrically is, which differs by under a degree only near the horizon.

const RAD = Math.PI / 180
const DAY_MS = 86_400_000
const sin = (deg: number) => Math.sin(deg * RAD)
const cos = (deg: number) => Math.cos(deg * RAD)
const mod = (value: number, by: number) => ((value % by) + by) % by

export interface SunPosition {
  /** degrees from north toward east, [0, 360) */
  azimuth: number
  /** degrees above the horizon; negative below it */
  elevation: number
}

/** Where the sun stands at this moment (UTC milliseconds) seen from this latitude and longitude (degrees, east positive). */
export function sunPosition(utcMs: number, latitude: number, longitude: number): SunPosition {
  const julianDay = utcMs / DAY_MS + 2440587.5
  const t = (julianDay - 2451545) / 36525 // Julian centuries since J2000
  const meanLong = mod(280.46646 + t * (36000.76983 + t * 0.0003032), 360)
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t)
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const centre =
    sin(meanAnomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) + sin(2 * meanAnomaly) * (0.019993 - 0.000101 * t) + sin(3 * meanAnomaly) * 0.000289
  const omega = 125.04 - 1934.136 * t
  const apparentLong = meanLong + centre - 0.00569 - 0.00478 * sin(omega)
  const meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
  const obliquity = meanObliquity + 0.00256 * cos(omega)
  const declination = Math.asin(sin(obliquity) * sin(apparentLong)) / RAD
  const y = Math.tan((obliquity / 2) * RAD) ** 2
  // The equation of time, in minutes: how far the sun runs ahead of a clock's mean sun.
  const equationOfTime =
    (4 / RAD) *
    (y * sin(2 * meanLong) -
      2 * eccentricity * sin(meanAnomaly) +
      4 * eccentricity * y * sin(meanAnomaly) * cos(2 * meanLong) -
      0.5 * y * y * sin(4 * meanLong) -
      1.25 * eccentricity * eccentricity * sin(2 * meanAnomaly))
  const minutes = mod(utcMs, DAY_MS) / 60_000
  const trueSolarMinutes = mod(minutes + equationOfTime + 4 * longitude, 1440)
  const hourAngle = trueSolarMinutes / 4 - 180
  const cosZenith = sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hourAngle)
  const elevation = 90 - Math.acos(Math.min(1, Math.max(-1, cosZenith))) / RAD
  // Measured from south toward west, then turned to from north toward east.
  const fromSouth = Math.atan2(sin(hourAngle), cos(hourAngle) * sin(latitude) - Math.tan(declination * RAD) * cos(latitude)) / RAD
  return { azimuth: mod(fromSouth + 180, 360), elevation }
}

/**
 * The unit vector toward the sun in scene coordinates (SPEC C3): north is (sin n, 0, -cos n) and east (cos n, 0, sin n)
 * for the site's north n, so with north 0 north is -z, screen-up in Plan.
 */
export function sunDirection(azimuth: number, elevation: number, north: number): [number, number, number] {
  const n = north * RAD
  const level = cos(elevation)
  const towardNorth = level * cos(azimuth)
  const towardEast = level * sin(azimuth)
  return [towardNorth * Math.sin(n) + towardEast * Math.cos(n), sin(elevation), -towardNorth * Math.cos(n) + towardEast * Math.sin(n)]
}

/** The year the app's days fall in: any year without a leap day. */
export const SUN_YEAR = 2026

/** The moment of a day of the year (1..365) and an hour of local solar time (longitude 0, so UTC is solar time). */
export const solarMoment = (day: number, hour: number): number => Date.UTC(SUN_YEAR, 0, day) + hour * 3_600_000

/**
 * v45 (SPEC v45 E3): New's sun at a day of the year, an hour, a latitude and the site's north: its elevation (degrees)
 * and a unit vector toward it. One function for the light and the neighbours' ground shadows, so the two never part.
 */
export function sunToward(day: number, hour: number, latitude: number, north: number): { elevation: number; toSun: [number, number, number] } {
  const sun = sunPosition(solarMoment(day, hour), latitude, 0)
  return { elevation: sun.elevation, toSun: sunDirection(sun.azimuth, sun.elevation, north) }
}
