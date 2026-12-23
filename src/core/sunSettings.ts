// The app's time of day (SPEC v21 21c, C2): a day of the year and an hour of local solar time, at longitude 0 so UTC is
// solar time. UI settings, never in the house; the site (latitude, north) is in the doc. v51: the light mood picked and
// the weather too, which this browser remembers (SPEC v51 rules 4 to 6).
import { useMemo } from 'react'
import { create } from 'zustand'
import { LATITUDE_MAX } from './constants'
import { isDark, moodHour, skyNow, type Mood, type SkyNow, type Weather } from './moods'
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
  /** v51: the mood picked, let go of when the time is moved by hand */
  mood: Mood | null
  weather: Weather
  setDay: (day: number) => void
  setHour: (hour: number) => void
  pickMood: (mood: Mood) => void
  /** Overcast on or off; on in the dark, it takes the day to noon */
  setWeather: (weather: Weather) => void
}

export const MOOD_KEY = 'house-builder:mood'
const latitudeNow = () => useHouse.getState().doc.site.latitude

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

export const useSunSettings = create<SunSettings>()((set, get) => ({
  day: DEFAULT_DAY,
  hour: DEFAULT_HOUR,
  mood: null,
  weather: 'clear',
  setDay: (value) => {
    const day = clamp(Math.round(value), 1, DAYS_IN_YEAR)
    const { mood } = get()
    set(mood ? { day, hour: moodHour(mood, day, latitudeNow()) } : { day })
  },
  setHour: (hour) => {
    set({ hour: clamp(hour, 0, 24), mood: null })
    remember()
  },
  pickMood: (mood) => {
    set({ mood, weather: 'clear', hour: moodHour(mood, get().day, latitudeNow()) })
    remember()
  },
  setWeather: (weather) => {
    const { day, hour, mood } = get()
    // Night is drawn dark even where the sun hardly sinks (moods.ts, skyNow).
    const dark = mood === 'night' || isDark(day, hour, latitudeNow())
    set(weather === 'overcast' ? { weather, mood: null, ...(dark ? { hour: 12 } : {}) } : { weather })
    remember()
  },
}))

/** Writes the mood and the weather down for this browser, where it lets us. */
function remember(): void {
  const { mood, weather } = useSunSettings.getState()
  try {
    globalThis.localStorage?.setItem(MOOD_KEY, JSON.stringify({ mood, weather }))
  } catch {
    // Not kept: the light is as picked for this page.
  }
}

/** What this browser wrote down, anything else in its place read as nothing picked. */
export function readMood(text: string | null): Pick<SunSettings, 'mood' | 'weather'> {
  type Kept = { mood?: unknown; weather?: unknown }
  let kept = null as Kept | null
  try {
    kept = JSON.parse(text ?? 'null') as Kept | null
  } catch {
    // not ours
  }
  if (kept?.weather === 'overcast') return { mood: null, weather: 'overcast' }
  const mood = kept?.mood
  return { mood: mood === 'noon' || mood === 'golden' || mood === 'night' ? mood : null, weather: 'clear' }
}

/**
 * Once the house is there, before the first render: the light this browser last had, and from then on a mood's hour
 * follows the place (a site edited, undone, or another house). Never called for the reference renders.
 */
export function startMoods(): () => void {
  let text: string | null = null
  try {
    text = globalThis.localStorage?.getItem(MOOD_KEY) ?? null
  } catch {
    // The page starts with nothing picked.
  }
  const follow = () => {
    const { mood, day, hour } = useSunSettings.getState()
    const next = mood ? moodHour(mood, day, latitudeNow()) : hour
    if (next !== hour) useSunSettings.setState({ hour: next })
  }
  useSunSettings.setState(readMood(text))
  follow()
  return useHouse.subscribe((state, before) => {
    if (state.doc.site.latitude !== before.doc.site.latitude) follow()
  })
}

/** Where the sun stands now over this site, and whether clouds hide it. */
export function useSkyNow(site: { latitude: number; north: number }): SkyNow & { overcast: boolean } {
  const day = useSunSettings((s) => s.day)
  const hour = useSunSettings((s) => s.hour)
  const mood = useSunSettings((s) => s.mood)
  const overcast = useSunSettings((s) => s.weather === 'overcast')
  const { latitude, north } = site
  return useMemo(() => ({ ...skyNow(day, hour, mood, { latitude, north }), overcast }), [day, hour, mood, latitude, north, overcast])
}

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
