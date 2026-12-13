// The app's time of day (SPEC v21 21c, C2): a day of the year and an hour of local solar time, at longitude 0 so UTC is
// solar time. UI settings, never saved; the site (latitude, north) is in the doc.
import { create } from 'zustand'
import { LATITUDE_MAX } from './constants'
import { useHouse } from './store'
import { SUN_YEAR } from './sun'

/**
 * The defaults put the sun where Classic's fixed sun is, so the looks compare fairly: searched over every day and
 * quarter hour at the default site (latitude 35, north 0), 24 March at 14:45 is 0.34 degrees from normalize(SUN_AT)
 * (azimuth 236.8, elevation 40.2; Classic's is 237.1, 40.0). sunSettings.test.ts checks it.
 */
export const DEFAULT_DAY = 83
export const DEFAULT_HOUR = 14.75

export const DAYS_IN_YEAR = 365
export const HOUR_STEP = 0.25

interface SunSettings {
  /** day of the year, 1..365 */
  day: number
  /** local solar time in hours, 0..24 */
  hour: number
  setDay: (day: number) => void
  setHour: (hour: number) => void
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

export const useSunSettings = create<SunSettings>()((set) => ({
  day: DEFAULT_DAY,
  hour: DEFAULT_HOUR,
  setDay: (day) => set({ day: clamp(Math.round(day), 1, DAYS_IN_YEAR) }),
  setHour: (hour) => set({ hour: clamp(hour, 0, 24) }),
}))

/** "14:45"; 24 reads "24:00", the end of the day. */
export function hourLabel(hour: number): string {
  const minutes = Math.round(hour * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** "13 Dec", in a year without a leap day. */
export function dayLabel(day: number): string {
  const date = new Date(Date.UTC(SUN_YEAR, 0, day))
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

export type SiteField = 'latitude' | 'north'

/** North is a whole circle, so it wraps into [0, 360): 360 is 0, 365 is 5, -10 is 350. */
export const wrapNorth = (value: number): number => {
  const wrapped = ((value % 360) + 360) % 360
  // A tiny negative value can round up to exactly 360 here; that is 0 on the circle.
  return wrapped >= 360 ? 0 : wrapped
}

/** A typed value held to the field's range: latitude clamps to ±LATITUDE_MAX; north wraps into [0, 360). */
export const clampSite = (field: SiteField, value: number): number =>
  field === 'latitude' ? clamp(value, -LATITUDE_MAX, LATITUDE_MAX) : wrapNorth(value)

/** One field of the site into the doc, clamped, as one "Site" undo step; a value that is not a number changes nothing. */
export function commitSite(field: SiteField, value: number): void {
  if (!Number.isFinite(value)) return
  const next = clampSite(field, value)
  useHouse.getState().commit('Site', (draft) => {
    draft.site = { ...draft.site, [field]: next }
  })
}
