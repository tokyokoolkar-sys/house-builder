// The time of day and the site (SPEC v21 21c, C2, C4).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SITE } from './constants'
import { emptyDoc } from './doc'
import { useHouse } from './store'
import { moodHour } from './moods'
import { solarMoment, sunDirection, sunPosition } from './sun'
import { commitSite, dayLabel, DEFAULT_DAY, DEFAULT_HOUR, hourLabel, MOOD_KEY, readMood, startMoods, useSunSettings } from './sunSettings'
import { useUI } from './ui'

/** Classic's fixed sun (scene/Lights SUN_AT), as a unit vector */
const SUN_AT = [-17, 17, 11]
const CLASSIC = SUN_AT.map((v) => v / Math.hypot(...SUN_AT))
const angleTo = (v: number[]) => (Math.acos(Math.min(1, v.reduce((sum, value, i) => sum + value * CLASSIC[i], 0))) * 180) / Math.PI
const angleAt = (day: number, hour: number) => {
  const sun = sunPosition(solarMoment(day, hour), DEFAULT_SITE.latitude, 0)
  return angleTo(sunDirection(sun.azimuth, sun.elevation, DEFAULT_SITE.north))
}

beforeEach(() => {
  useUI.setState({ viewing: null })
  useHouse.setState({ doc: emptyDoc(), past: [], future: [], canUndo: false, canRedo: false } as never)
})

describe('the default time', () => {
  it("puts the sun within 5 degrees of Classic's at the default site", () => {
    expect(angleAt(DEFAULT_DAY, DEFAULT_HOUR)).toBeLessThan(5)
    expect(useSunSettings.getState()).toMatchObject({ day: DEFAULT_DAY, hour: DEFAULT_HOUR })
  })

  it('is the nearest day and quarter hour there is (the search behind the constants)', () => {
    let best = Infinity
    for (let day = 1; day <= 365; day++) for (let hour = 0; hour <= 24; hour += 0.25) best = Math.min(best, angleAt(day, hour))
    expect(angleAt(DEFAULT_DAY, DEFAULT_HOUR)).toBeCloseTo(best, 9)
  })
})

describe('the read-outs', () => {
  it('reads hours as hh:mm', () => {
    expect(hourLabel(0)).toBe('00:00')
    expect(hourLabel(14.75)).toBe('14:45')
    expect(hourLabel(9.25)).toBe('09:15')
    expect(hourLabel(24)).toBe('24:00')
  })

  it('reads days as a date in a year without a leap day', () => {
    expect(dayLabel(1)).toBe('1 Jan')
    expect(dayLabel(60)).toBe('1 Mar')
    expect(dayLabel(347)).toBe('13 Dec')
    expect(dayLabel(365)).toBe('31 Dec')
  })

  it('holds the sliders to their ranges', () => {
    useSunSettings.getState().setDay(400)
    useSunSettings.getState().setHour(-3)
    expect(useSunSettings.getState()).toMatchObject({ day: 365, hour: 0 })
    useSunSettings.setState({ day: DEFAULT_DAY, hour: DEFAULT_HOUR })
  })
})

describe('the site fields', () => {
  it('commit one "Site" undo step', () => {
    commitSite('latitude', -12.5)
    const { doc, past } = useHouse.getState()
    expect(doc.site).toEqual({ latitude: -12.5, north: 0 })
    expect(past.map((entry) => entry.label)).toEqual(['Site'])
    useHouse.getState().undo()
    expect(useHouse.getState().doc.site).toEqual(DEFAULT_SITE)
  })

  it('clamp latitude to ±66', () => {
    commitSite('latitude', 80)
    expect(useHouse.getState().doc.site.latitude).toBe(66)
    commitSite('latitude', -90)
    expect(useHouse.getState().doc.site.latitude).toBe(-66)
  })

  it('wrap north into [0, 360): 360 is 0, 365 is 5, -10 is 350, 359 stays', () => {
    commitSite('north', 360)
    expect(useHouse.getState().doc.site.north).toBe(0)
    commitSite('north', 365)
    expect(useHouse.getState().doc.site.north).toBe(5)
    commitSite('north', -10)
    expect(useHouse.getState().doc.site.north).toBe(350)
    commitSite('north', 359)
    expect(useHouse.getState().doc.site.north).toBe(359)
  })

  it('wraps a north step past 359 to 0 and below 0 to 359', () => {
    commitSite('north', 359)
    commitSite('north', 359 + 1)
    expect(useHouse.getState().doc.site.north).toBe(0)
    commitSite('north', 0 - 1)
    expect(useHouse.getState().doc.site.north).toBe(359)
  })

  it('change nothing for a value that is not a number, or the same value', () => {
    commitSite('north', Number.NaN)
    commitSite('latitude', 35)
    expect(useHouse.getState().past).toHaveLength(0)
  })
})

describe('the light moods (SPEC v51 rules 4 to 6)', () => {
  const now = () => useSunSettings.getState()
  let kept: Record<string, string>
  let stop: (() => void) | undefined

  beforeEach(() => {
    kept = {}
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) })
    useSunSettings.setState({ day: DEFAULT_DAY, hour: DEFAULT_HOUR, mood: null, weather: 'clear' })
  })
  afterEach(() => {
    stop?.()
    stop = undefined
    vi.unstubAllGlobals()
    useSunSettings.setState({ day: DEFAULT_DAY, hour: DEFAULT_HOUR, mood: null, weather: 'clear' })
  })

  it('go to their hour and keep the day; moving the time by hand lets go', () => {
    now().pickMood('night')
    expect(now()).toMatchObject({ day: DEFAULT_DAY, hour: moodHour('night', DEFAULT_DAY, 35), mood: 'night' })
    now().setHour(20)
    expect(now()).toMatchObject({ hour: 20, mood: null })
  })

  it('work the hour out again for another day, and only while one is picked', () => {
    now().pickMood('golden')
    now().setDay(172)
    expect(now()).toMatchObject({ day: 172, mood: 'golden', hour: moodHour('golden', 172, 35) })
    expect(now().hour).not.toBe(moodHour('golden', DEFAULT_DAY, 35))
    now().setHour(9)
    now().setDay(10)
    expect(now().hour).toBe(9)
  })

  it('work it out again for another place: a site edited, undone, or another house', () => {
    stop = startMoods()
    now().pickMood('golden')
    const home = now().hour
    commitSite('latitude', 60)
    expect(now().hour).toBe(moodHour('golden', DEFAULT_DAY, 60))
    expect(now().hour).not.toBe(home)
    useHouse.getState().undo()
    expect(now().hour).toBe(home)
    const other = emptyDoc()
    other.site.latitude = 60
    useHouse.getState().load(other)
    expect(now().hour).toBe(moodHour('golden', DEFAULT_DAY, 60))
    expect(now().mood).toBe('golden')
  })

  it('leave a time set by hand alone when the place changes', () => {
    stop = startMoods()
    now().setHour(9)
    commitSite('latitude', 60)
    expect(now().hour).toBe(9)
  })

  it('Overcast is weather: it keeps the hour, stays as the time and day move, and the other three clear it', () => {
    now().setHour(9)
    now().setWeather('overcast')
    expect(now()).toMatchObject({ hour: 9, weather: 'overcast', mood: null })
    now().setHour(21)
    now().setDay(200)
    expect(now()).toMatchObject({ hour: 21, weather: 'overcast' })
    for (const mood of ['noon', 'golden', 'night'] as const) {
      now().setWeather('overcast')
      now().pickMood(mood)
      expect(now()).toMatchObject({ mood, weather: 'clear' })
    }
  })

  it('Overcast picked at Night goes to noon in the far north too, where the sun hardly sinks', () => {
    useHouse.setState((s) => ({ doc: { ...s.doc, site: { ...s.doc.site, latitude: 66 } } }))
    now().setDay(172)
    now().pickMood('night')
    now().setWeather('overcast')
    expect(now()).toMatchObject({ hour: 12, weather: 'overcast', mood: null })
  })

  it('Overcast picked in the dark goes to noon; pressed again it clears and leaves the hour', () => {
    now().pickMood('night')
    now().setWeather('overcast')
    expect(now()).toMatchObject({ hour: 12, weather: 'overcast', mood: null })
    now().setHour(15)
    now().setWeather('clear')
    expect(now()).toMatchObject({ hour: 15, weather: 'clear' })
  })

  it('are there again in this browser next time, and nothing of them is in the house', () => {
    const before = JSON.stringify(useHouse.getState().doc)
    now().pickMood('night')
    expect(JSON.stringify(useHouse.getState().doc)).toBe(before)
    expect(useHouse.getState().past).toHaveLength(0)
    useSunSettings.setState({ hour: DEFAULT_HOUR, mood: null })
    stop = startMoods()
    expect(now()).toMatchObject({ mood: 'night', hour: moodHour('night', DEFAULT_DAY, 35) })
    stop()
    now().setWeather('overcast')
    useSunSettings.setState({ hour: DEFAULT_HOUR, weather: 'clear' })
    stop = startMoods()
    expect(now()).toMatchObject({ mood: null, weather: 'overcast', hour: DEFAULT_HOUR })
  })

  it('starts plain with nothing kept, or something that is not ours', () => {
    for (const text of [null, '', '{', '[]', '3', 'null', '{"mood":"dawn","weather":7}']) expect(readMood(text), String(text)).toEqual({ mood: null, weather: 'clear' })
    kept[MOOD_KEY] = '{'
    stop = startMoods()
    expect(now()).toMatchObject({ hour: DEFAULT_HOUR, mood: null, weather: 'clear' })
  })
})
