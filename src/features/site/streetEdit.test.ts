// v23 (SPEC v23 X3): the street and its wind, through the functions that a click on a side, the bar and More call (no DOM in the tests).
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import {
  DEFAULT_WIND,
  putStreet,
  removeStreet,
  setStreetStyle,
  setWind,
  shuffleStreet,
  siteWithStreet,
  STREET_WENT,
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

describe('the street and the wind, one undo step each', () => {
  it('a click on a side is one "Street" step; undo takes it back', () => {
    putStreet('top', 'suburb')
    expect(site().context?.streets).toEqual(['top'])
    expect(site().context?.wind).toBe(225)
    const seed = site().context!.seed
    expect(Number.isInteger(seed) && seed >= 0 && seed <= 2 ** 31 - 1).toBe(true)
    expect(house().past.at(-1)?.label).toBe('Street')
    putStreet('top', 'suburb')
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
    putStreet('left', 'suburb')
    expect(site()).toMatchObject({ latitude: 50, north: 40 })
  })

  it('Shuffle gives a new seed in one step, and does nothing without a context', () => {
    const steps = house().past.length
    shuffleStreet(() => 9)
    expect(house().past.length).toBe(steps)
    putStreet('bottom', 'suburb')
    shuffleStreet(() => 9)
    expect(site().context?.seed).toBe(9)
    expect(site().context?.streets).toEqual(['bottom'])
    expect(house().past.at(-1)?.label).toBe('Shuffle street')
  })

  it('Wind from stores the compass bearing in one step, and does nothing without a context or when unchanged', () => {
    const steps = house().past.length
    setWind(90)
    expect(house().past.length).toBe(steps)
    putStreet('top', 'suburb')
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

describe('the style of the street (SPEC v53 rule 20)', () => {
  it('another style is one "Street style" step; the suburb is stored as no style; nothing without a context or when unchanged', () => {
    const steps = house().past.length
    setStreetStyle('village')
    expect(house().past.length).toBe(steps)
    putStreet('top', 'suburb')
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
})

describe('a click on a side with a street in the hand (SPEC v57 rule 13)', () => {
  const now = () => [site().context?.streets, site().context?.style]
  it('puts that street there, takes away this very one, and gives every side its style, one step each', () => {
    const seed = () => 7
    putStreet('top', 'dutch', seed)
    expect([now(), site().context?.seed]).toEqual([[['top'], 'dutch'], 7])
    putStreet('right', 'dutch', () => 8)
    expect([now(), site().context?.seed]).toEqual([[['top', 'right'], 'dutch'], 7])
    // One that has another street stays where it is and becomes this one, and the other side with it.
    putStreet('top', 'village')
    expect(now()).toEqual([['top', 'right'], 'village'])
    putStreet('left', 'suburb')
    expect(now()).toEqual([['right', 'left'], undefined])
    putStreet('left', 'suburb')
    putStreet('right', 'suburb')
    expect(site()).not.toHaveProperty('context')
    expect(house().past.map(({ label }) => label)).toEqual(Array(6).fill('Street'))
    house().undo()
    expect(now()).toEqual([['right'], undefined])
  })

  it('is not what Delete does: that takes the one side away and leaves the others as they are', () => {
    putStreet('top', 'japanese')
    putStreet('left', 'japanese')
    removeStreet('top')
    expect([now(), house().past.at(-1)?.label]).toEqual([[['left'], 'japanese'], 'Remove street'])
    const steps = house().past.length
    removeStreet('top')
    expect(house().past.length).toBe(steps)
    removeStreet('left')
    expect(site()).not.toHaveProperty('context')
  })
})

describe('a third street (v57)', () => {
  it('takes the place of the oldest and says so; nothing else says it', () => {
    const said = () => useUI.getState().toasts.map(({ message }) => message)
    useHouse.getState().load(emptyDoc())
    useUI.setState({ toasts: [] })
    putStreet('top', 'dutch')
    putStreet('left', 'dutch')
    putStreet('left', 'village')
    putStreet('left', 'village')
    putStreet('left', 'village')
    expect(said()).toEqual([])
    putStreet('right', 'village')
    expect(useHouse.getState().doc.site.context?.streets).toEqual(['left', 'right'])
    expect(said()).toEqual([STREET_WENT])
  })
})
