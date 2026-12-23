// The Sun button and its popover (SPEC v21 21c, C4): New only; time, date and the site's fields.
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAtmosphereStore } from '../core/atmosphere'
import { useLookStore } from '../core/look'
import { usePhotoStore } from '../core/photo'
import { useHouse } from '../core/store'
import { useSunSettings } from '../core/sunSettings'
import { useUI } from '../core/ui'
import { SunButton, SunPopover } from './ActionCluster'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useLookStore, useSunSettings, usePhotoStore, useAtmosphereStore] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}

beforeEach(() => {
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
  useSunSettings.setState({ day: 347, hour: 9.25 })
})

describe('the Sun button', () => {
  it('is there only in New, titled for the sun and the time', () => {
    expect(html(<SunButton />)).toBe('')
    useLookStore.setState({ look: 'new' })
    const markup = html(<SunButton />)
    expect(markup).toContain('aria-label="Sun"')
    expect(markup).toContain('title="Sun and time of day"')
  })

  it('is not there in Plan, which draws Classic', () => {
    useLookStore.setState({ look: 'new' })
    useUI.setState({ cameraMode: 'plan' })
    expect(html(<SunButton />)).toBe('')
  })
})

describe('the light moods (SPEC v51 rule 4)', () => {
  const pressed = () => [...html(<SunPopover onClose={() => {}} />).matchAll(/aria-pressed="(true|false)"[^>]*>([^<]+)</g)].slice(0, 4).map(([, on, label]) => [label, on === 'true'])

  it('start the card, none pressed for a time set by hand', () => {
    useSunSettings.setState({ mood: null, weather: 'clear' })
    expect(pressed()).toEqual([['Noon', false], ['Golden hour', false], ['Overcast', false], ['Night', false]])
  })

  it('show the one picked, and Overcast with the time set by hand', () => {
    useSunSettings.getState().pickMood('golden')
    expect(pressed().filter(([, on]) => on)).toEqual([['Golden hour', true]])
    useSunSettings.getState().setWeather('overcast')
    useSunSettings.getState().setHour(10)
    expect(pressed().filter(([, on]) => on)).toEqual([['Overcast', true]])
    useSunSettings.setState({ mood: null, weather: 'clear' })
  })
})

describe('the Sun popover', () => {
  it('shows the time and date, and the site as fields with their ranges', () => {
    const markup = html(<SunPopover onClose={() => {}} />)
    expect(markup).toContain('>09:15<')
    expect(markup).toContain('>13 Dec<')
    expect(markup).toMatch(/aria-label="Time of day" min="0" max="24" step="0.25"/)
    expect(markup).toMatch(/aria-label="Day of the year" min="1" max="365" step="1"/)
    expect(markup).toMatch(/aria-label="Latitude" min="-66" max="66" value="35"/)
    expect(markup).toMatch(/aria-label="North" value="0"/)
  })

  it('has the Atmosphere setting on either renderer (SPEC v51 rule 11)', () => {
    const row = () => /<div class="popover-row setting-row"><span>Atmosphere<\/span>(.*?)<\/div><\/div>/.exec(html(<SunPopover onClose={() => {}} />))?.[1] ?? ''
    useAtmosphereStore.setState({ atmosphere: 'on' })
    expect(row()).toMatch(/aria-pressed="true"[^>]*>On</)
    useAtmosphereStore.setState({ atmosphere: 'off' })
    expect(row()).toMatch(/aria-pressed="true"[^>]*>Off</)
  })

  it('has the Photo textures setting, Off by default, on either renderer (the tests draw WebGL, with no Bounced light row)', () => {
    usePhotoStore.setState({ photo: 'off' })
    const markup = html(<SunPopover onClose={() => {}} />)
    expect(markup).not.toContain('Bounced light')
    expect(markup).not.toContain('Traced glass')
    const row = /<div class="popover-row setting-row"><span>Photo textures<\/span>(.*?)<\/div><\/div>/.exec(markup)?.[1] ?? ''
    expect(row).toMatch(/aria-pressed="true"[^>]*>Off</)
    usePhotoStore.setState({ photo: 'on' })
    expect(html(<SunPopover onClose={() => {}} />)).toMatch(/aria-pressed="true"[^>]*>On</)
  })
})
