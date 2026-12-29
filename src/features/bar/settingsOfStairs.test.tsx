// SPEC v57 rule 36 for stairs, which had their bar already: every setting of theirs in v56 can still be reached (settingsKit).
import { describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair } from '../../core/types'
import { takePart } from './barStore'
import { more } from './settingsFollow'
import { allViewsOf, LISTS, pressIn, testCards, testNames, typeIn, type Setting } from './settingsKit'
import { Strip } from './Strip'
import { barHouse, markup, names, open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const stair = () => useHouse.getState().doc.stairs.s
const select = (house: HouseDoc) => open(house, { kind: 'stair', id: 's' })

const typed = (label: string, value: number, old: (own: Stair) => Stair): Setting<Stair> => ({ place: `More, ${label}`, set: () => typeIn(more(), label, value), old })

const SETTINGS: Record<string, Setting<Stair>> = {
  Width: typed('Width', 1.2, (own) => ({ ...own, width: 1.2 })),
  Climb: typed('Climb', 3, (own) => ({ ...own, climb: 3 })),
  'Step depth': typed('Step depth', 25, (own) => ({ ...own, going: 0.25 })),
  Turns: { place: 'More, Turns', set: (option) => pressIn(more(), 'Turns', option), old: (own, option) => ({ ...own, turn: option.toLowerCase() as Stair['turn'] }) },
  'Railing upstairs': { place: 'More, Railing upstairs', set: (option) => pressIn(more(), 'Railing upstairs', option), old: (own, option) => ({ ...own, railing: option === 'On' }) },
}

const HOUSES: Record<string, HouseDoc> = {
  stair: barHouse({ stair: { handrail: 'left', railing: true } }),
  spiral: barHouse({ stair: { handrail: 'left', railing: true, kind: 'spiral' } }),
}
const IN_THE_HAND = 'in the hand: stair'

allViewsOf('stairs', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({ houses: HOUSES, of: (house) => house.stairs.s, now: stair, open: select, settings: SETTINGS, loose: {} })

describe('the names of the bar, the strip and More', () => {
  it.each(Object.keys(HOUSES))('%s', (view) => testNames(view, () => select(structuredClone(HOUSES[view]))))

  it('in the hand', () => {
    open(barHouse())
    takePart('stair')
    expect(names(markup(<Strip />))).toEqual(expect.arrayContaining(LISTS[IN_THE_HAND].strip))
  })
})
