// SPEC v57 rule 36 for the garden, the street and the lot: every setting the Site card of v56 had can still be reached (settingsKit).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useClayStore } from '../../core/clay'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { StreetSide } from '../../core/types'
import { useUI } from '../../core/ui'
import { ChallengeBrief } from '../sitediagram/ChallengeBrief'
import { hideBrief, useBrief } from '../sitediagram/briefStore'
import { takeStreet } from '../site/heldStreet'
import { setLotSize } from '../site/lotEdit'
import { putStreet, setStreetHex, setWind, WIND_BEARINGS } from '../site/streetEdit'
import { takePart, toggleChange } from './barStore'
import { barThing } from './barThing'
import { pickChange, pickNew } from './looks'
import { GARDEN_PICTURES } from './partPictures'
import { SelectionBar } from './SelectionBar'
import { allViewsOf, groupOf, LISTS, pressIn } from './settingsKit'
import { Strip } from './Strip'
import { StreetMore } from './StreetMore'
import { markup, names, open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))

const VIEWS = ['in the hand: site', 'in the hand: site, with a street'] as const
const BRIEF = "a challenge's brief"
allViewsOf('garden', [...VIEWS, BRIEF])

const context = () => useHouse.getState().doc.site.context
const look = (name: string, group?: string) => GARDEN_PICTURES.find((picture) => picture.name === name && (!group || picture.group === group))!.look

/** The strip under "New garden" has it, and a press puts it in the hand. */
const picture = (name: string, group: string) => {
  takePart('garden')
  expect(names(markup(<Strip />))).toContain(name)
  pickNew('garden', look(name, group))
  expect(useUI.getState().tool).toBe({ Ground: 'floor', Fences: 'railing' }[group])
}
/** More of the street that is held. */
const more = (group: string, option: string) => pressIn(<StreetMore />, group, option)

/** Each line of the card, by its group: where it is now, changed there. */
const PLACES: Record<string, (option: string) => void> = {
  // The two arrows on the lot's edges, whose number is typed in (SiteLayer.test).
  Width: () => (setLotSize({ w: 30 }), expect(useHouse.getState().doc.lot?.w).toBe(30)),
  Depth: () => (setLotSize({ d: 30 }), expect(useHouse.getState().doc.lot?.d).toBe(30)),
  // Its side of the lot is clicked with a street in the hand (SiteLayer.test).
  Street(option) {
    if (option === 'Shuffle') return expect(names(markup(<SelectionBar />))).toContain('Shuffle')
    const side = option.toLowerCase() as StreetSide
    const had = context()!.streets.includes(side)
    putStreet(side, 'suburb')
    expect(context()?.streets.includes(side) ?? false).toBe(!had)
  },
  Ground: (option) => picture(option, 'Ground'),
  Fences: (option) => picture(option, 'Fences'),
  // One picture for each of its shapes.
  Plants(option) {
    takePart('garden')
    expect(names(markup(<Strip />)).some((name) => name === option || name.startsWith(`${option}, `))).toBe(true)
  },
  'Street style'(option) {
    toggleChange('street')
    expect(names(markup(<Strip />))).toContain(option)
    pickChange(barThing()!, look(option).slice('street:'.length))
    expect(`street:${context()?.style ?? 'suburb'}`).toBe(look(option))
  },
  'Hex tiling'(option) {
    setStreetHex(option === 'Off')
    more('Hex tiling', option)
    expect(context()?.hex !== false).toBe(option === 'On')
  },
  Neighbours(option) {
    useClayStore.getState().setClay(option === 'Clay' ? 'off' : 'on')
    more('Neighbours', option)
    expect(useClayStore.getState().clay).toBe(option === 'Clay' ? 'on' : 'off')
  },
  'Wind from'(option) {
    const { bearing } = WIND_BEARINGS.find(({ label }) => label === option)!
    setWind((bearing + 45) % 360)
    more('Wind from', option)
    expect(context()?.wind).toBe(bearing)
  },
  Challenge() {
    hideBrief()
    more('Challenge', 'Brief')
    expect(markup(<ChallengeBrief />)).toContain('aria-label="Brief"')
  },
}

describe.each(VIEWS)('%s', (view) => {
  beforeEach(() => {
    open(emptyDoc())
    putStreet('top', 'suburb')
    takeStreet('top')
  })

  // A press on a ground, a fence or a plant brought the card of the tool that lays it: those lines are of that part, and are looked at there.
  // The colour of a pool's sides is given to it once it is there, on the floor it is.
  const others = ['in the hand: floor', 'in the hand: furniture', 'in the hand: railing', 'drawn floor'].map((one) => LISTS[one])
  const lines = Object.entries(LISTS[view]).flatMap(([key, options]) => options.map((option): [string, string, string] => [groupOf(key), option, key]))

  it.each(lines)('%s: %s', (group, option, key) => {
    if (PLACES[group]) return PLACES[group](option)
    expect(others.some((other) => other[key]?.includes(option)), 'of another part').toBe(true)
  })
})

it('the brief, with its Close', () => {
  open(emptyDoc())
  putStreet('top', 'suburb')
  useBrief.setState({ open: true })
  expect(names(markup(<ChallengeBrief />))).toEqual(LISTS[BRIEF].other)
})
