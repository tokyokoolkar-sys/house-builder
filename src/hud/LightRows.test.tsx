// The light in Display (SPEC v21 21c, C4; v57 rule 29): New only; time, date and the site's fields.
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAtmosphereStore } from '../core/atmosphere'
import { useLookStore } from '../core/look'
import { useHouse } from '../core/store'
import { useSunSettings } from '../core/sunSettings'
import { useUI } from '../core/ui'
import { LightRows } from './LightRows'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useLookStore, useSunSettings, useAtmosphereStore] as const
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

describe('where it holds', () => {
  const off = () => /<fieldset[^>]*disabled=""/.test(html(<LightRows />))
  it('is off in Classic, on in New', () => {
    expect(off()).toBe(true)
    useLookStore.setState({ look: 'new' })
    expect(off()).toBe(false)
  })

  it('is off in Plan, which draws Classic', () => {
    useLookStore.setState({ look: 'new' })
    useUI.setState({ cameraMode: 'plan' })
    expect(off()).toBe(true)
  })
})

describe('the light moods (SPEC v51 rule 4)', () => {
  const pressed = () => [...html(<LightRows />).matchAll(/aria-pressed="(true|false)"[^>]*>([^<]+)</g)].slice(0, 4).map(([, on, label]) => [label, on === 'true'])

  it('start the group, none pressed for a time set by hand', () => {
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

describe('the sun and the site', () => {
  it('shows the time and date, and the site as fields with their ranges', () => {
    const markup = html(<LightRows />)
    expect(markup).toContain('>09:15<')
    expect(markup).toContain('>13 Dec<')
    expect(markup).toMatch(/aria-label="Time of day" min="0" max="24" step="0.25"/)
    expect(markup).toMatch(/aria-label="Day of the year" min="1" max="365" step="1"/)
    expect(markup).toMatch(/aria-label="Latitude" min="-66" max="66" value="35"/)
    expect(markup).toMatch(/aria-label="North" value="0"/)
  })

  it('has the Atmosphere setting on either renderer (SPEC v51 rule 11), and here, on WebGL, neither Bounced light nor Traced glass', () => {
    const lit = () => /aria-pressed="true"[^>]*>([^<]*)</.exec(html(<LightRows />).split('>Atmosphere<')[1])?.[1]
    useAtmosphereStore.setState({ atmosphere: 'on' })
    expect(lit()).toBe('On')
    useAtmosphereStore.setState({ atmosphere: 'off' })
    expect(lit()).toBe('Off')
    expect(html(<LightRows />)).not.toMatch(/Bounced light|Traced glass/)
  })
})
