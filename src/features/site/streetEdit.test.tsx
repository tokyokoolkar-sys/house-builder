// v23 (SPEC v23 X3): the Site card's Street and Wind rows, through the functions its buttons call (no DOM in the tests).
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { StreetStyle } from '../../core/types'
import { SiteOptions, StreetRows } from './SiteOptions'
import {
  DEFAULT_WIND,
  pressStreet,
  setStreetStyle,
  setWind,
  shuffleStreet,
  siteWithStreet,
  STREET_SIDE_LABELS,
  STREET_STYLE_LABELS,
  toggleStreet,
  WIND_BEARINGS,
} from './streetEdit'

const house = () => useHouse.getState()
const site = () => house().doc.site

beforeEach(() => house().load(emptyDoc()))

describe('toggleStreet: up to two sides, a third press replaces the oldest', () => {
  it('adds a side, and takes it off again', () => {
    expect(toggleStreet([], 'top')).toEqual(['top'])
    expect(toggleStreet(['top'], 'left')).toEqual(['top', 'left'])
    expect(toggleStreet(['top', 'left'], 'top')).toEqual(['left'])
    expect(toggleStreet(['left'], 'left')).toEqual([])
  })

  it('a third side pushes out the oldest, adjacent or opposite alike', () => {
    expect(toggleStreet(['top', 'left'], 'bottom')).toEqual(['left', 'bottom'])
    expect(toggleStreet(['left', 'bottom'], 'right')).toEqual(['bottom', 'right'])
  })
})

describe('siteWithStreet', () => {
  const bare = { latitude: 35, north: 10 }

  it('a first side makes a context with the seed given and the wind from the SW (225)', () => {
    expect(siteWithStreet(bare, 'top', () => 77)).toEqual({ ...bare, context: { streets: ['top'], seed: 77, wind: 225 } })
    expect(DEFAULT_WIND).toBe(225)
  })

  it('keeps the seed and wind while the sides change, and removes the context with the last side', () => {
    const one = { ...bare, context: { streets: ['top' as const], seed: 5, wind: 90 } }
    expect(siteWithStreet(one, 'right', () => 1).context).toEqual({ streets: ['top', 'right'], seed: 5, wind: 90 })
    const none = siteWithStreet(one, 'top')
    expect(none).toEqual(bare)
    expect('context' in none).toBe(false)
  })
})

describe('the Street and Wind buttons, one undo step each', () => {
  it('a side press is one "Street" step; undo takes it back', () => {
    pressStreet('top')
    expect(site().context?.streets).toEqual(['top'])
    expect(site().context?.wind).toBe(225)
    const seed = site().context!.seed
    expect(Number.isInteger(seed) && seed >= 0 && seed <= 2 ** 31 - 1).toBe(true)
    expect(house().past.at(-1)?.label).toBe('Street')
    pressStreet('top')
    expect(site().context).toBeUndefined()
    house().undo()
    expect(site().context?.streets).toEqual(['top'])
    house().undo()
    expect(site().context).toBeUndefined()
  })

  it('keeps the latitude and north', () => {
    house().commit('Site', (draft) => {
      draft.site = { latitude: 50, north: 40 }
    })
    pressStreet('left')
    expect(site()).toMatchObject({ latitude: 50, north: 40 })
  })

  it('Shuffle gives a new seed in one step, and does nothing without a context', () => {
    const steps = house().past.length
    shuffleStreet(() => 9)
    expect(house().past.length).toBe(steps)
    pressStreet('bottom')
    shuffleStreet(() => 9)
    expect(site().context?.seed).toBe(9)
    expect(site().context?.streets).toEqual(['bottom'])
    expect(house().past.at(-1)?.label).toBe('Shuffle street')
  })

  it('Wind from stores the compass bearing in one step, and does nothing without a context or when unchanged', () => {
    const steps = house().past.length
    setWind(90)
    expect(house().past.length).toBe(steps)
    pressStreet('top')
    setWind(90)
    expect(site().context?.wind).toBe(90)
    expect(house().past.at(-1)?.label).toBe('Wind')
    const after = house().past.length
    setWind(90)
    expect(house().past.length).toBe(after)
  })

  it('offers eight winds, N to NW clockwise, 45 degrees apart', () => {
    expect(WIND_BEARINGS.map((w) => w.label)).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])
    expect(WIND_BEARINGS.map((w) => w.bearing)).toEqual([0, 45, 90, 135, 180, 225, 270, 315])
  })
})

describe('the Site card shows the Street row', () => {
  it('four sides as seen in Plan; Shuffle and the winds only with a context', () => {
    let markup = renderToStaticMarkup(<SiteOptions />)
    expect(markup).toContain('Street')
    for (const { label } of STREET_SIDE_LABELS) expect(markup).toContain(`>${label}</button>`)
    expect(markup).not.toContain('>Shuffle</button>')
    expect(markup).not.toContain('Wind from')
    markup = renderToStaticMarkup(<StreetRows context={{ streets: ['right'], seed: 1, wind: 225 }} />)
    expect(markup).toContain('aria-pressed="true">Right</button>')
    expect(markup).toContain('aria-pressed="true">SW</button>')
    expect(markup).toContain('>Shuffle</button>')
    expect(markup).toContain('Wind from')
    for (const { label } of WIND_BEARINGS) expect(markup).toContain(`>${label}</button>`)
  })
})

describe('the Street style and Neighbours rows (SPEC v53 rules 43, 44)', () => {
  it('a style press is one "Street style" step; the suburb is stored as no style; nothing without a context or when unchanged', () => {
    const steps = house().past.length
    setStreetStyle('village')
    expect(house().past.length).toBe(steps)
    pressStreet('top')
    setStreetStyle('village')
    expect(site().context?.style).toBe('village')
    expect(house().past.at(-1)?.label).toBe('Street style')
    const after = house().past.length
    setStreetStyle('village')
    expect(house().past.length).toBe(after)
    setStreetStyle('suburb')
    expect(site().context).not.toHaveProperty('style')
    house().undo()
    expect(site().context?.style).toBe('village')
  })

  it('a new street is a suburb, whatever the one before it was', () => {
    pressStreet('top')
    expect(site().context).not.toHaveProperty('style')
    setStreetStyle('dutch')
    pressStreet('right')
    expect(site().context?.style).toBe('dutch')
    pressStreet('top')
    pressStreet('right')
    expect(site().context).toBeUndefined()
    pressStreet('left')
    expect(site().context).not.toHaveProperty('style')
  })

  it('offers the four streets, the suburb pressed for one with no style; and Colour or Clay, Clay pressed at first', () => {
    expect(STREET_STYLE_LABELS.map((s) => s.label)).toEqual(['Suburb', 'Dutch row', 'Japanese street', 'Village lane'])
    const card = (style?: StreetStyle) => renderToStaticMarkup(<StreetRows context={{ streets: ['right'], seed: 1, wind: 225, ...(style ? { style } : {}) }} />)
    const markup = card()
    expect(markup).toContain('Street style')
    expect(markup).toContain('aria-pressed="true">Suburb</button>')
    expect(markup).toContain('aria-pressed="false">Colour</button>')
    expect(markup).toContain('aria-pressed="true">Clay</button>')
    for (const { style, label } of STREET_STYLE_LABELS) {
      const pressed = STREET_STYLE_LABELS.filter((one) => card(style).includes(`aria-pressed="true">${one.label}</button>`))
      expect(pressed.map((one) => one.label)).toEqual([label])
    }
    expect(renderToStaticMarkup(<SiteOptions />)).not.toContain('Street style')
  })
})
