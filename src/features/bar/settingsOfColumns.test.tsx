// SPEC v57 rule 36 for columns: every setting their cards of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRIM_FINISH_KINDS } from '../../core/constants'
import { columnPart, setPartColor, setPartKind } from '../../core/finishEdit'
import { DEFAULT_FINISH } from '../../core/finishes'
import { columnAt } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Column, FollowPair, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { numberOf } from '../../scene/arrowTestKit'
import { ColumnArrows } from '../columns/ColumnArrows'
import { setColumnSection } from '../columns/columnEdit'
import { columnToPlace } from '../columns/columnRules'
import { followerOfSelection } from '../follow/group'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { setMenu, takePart } from './barStore'
import { barThing } from './barThing'
import { pickChange, pickNew, thingPictures } from './looks'
import { SelectionBar } from './SelectionBar'
import { madeBy, more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, LISTS, testCards, typeIn, type Setting } from './settingsKit'
import { followedHouse, markup, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))

const doc = () => useHouse.getState().doc
const mine = (house: HouseDoc) => Object.values(house.columns).at(-1)!
const column = () => mine(doc())

let rig: Rig | null = null
async function typeAt(handle: string, value: number) {
  rig = await mountScene(<ColumnArrows columns={[column()]} />)
  await act(async () => numberOf(handle).ask(value))
}
const picker = () => {
  setMenu('column')
  return markup(<SelectionBar />)
}
const typed = (handle: string, value: number, old: Setting<Column>['old']): Setting<Column> => ({ place: `its handle, ${handle}`, set: () => typeAt(handle, value), old })

const SETTINGS: Record<string, Setting<Column>> = {
  Section: {
    place: 'its pictures',
    set: (option) => pickChange(barThing()!, thingPictures(doc(), barThing()!).find(({ name }) => name === option)!.look),
    old: (own, option) => ({ ...own, section: option === 'Round' ? 'round' : 'square' }),
  },
  Width: {
    place: 'its handle; More, Width, for one that follows and so has none',
    set: () => (followerOfSelection(doc(), { kind: 'column', id: column().id }) ? typeIn(more(), 'Width', 0.35) : typeAt('width', 0.35)),
    old: (own) => ({ ...own, width: 0.35 }),
  },
  Height: typed('height', 2.4, (own) => ({ ...own, height: 2.4 })),
  'Stands at': typed('stands', 0.5, (own) => columnAt(doc(), own, 0.5)),
  Finish: {
    place: "the bar's colour, Finish",
    set: (option) => {
      expect(picker()).toContain(`<span>${option}</span>`)
      setPartKind(columnPart(column().id), option.toLowerCase())
    },
    old: (own, option) => ({ ...own, finish: { ...own.finish, kind: option.toLowerCase() as (typeof TRIM_FINISH_KINDS)[number] } }),
  },
  Colour: {
    place: "the bar's colour",
    set: () => {
      expect(picker()).toContain('aria-label="Custom colour"')
      setPartColor(columnPart(column().id), '#123456')
    },
    old: (own) => ({ ...own, finish: { ...own.finish, color: '#123456' } }),
  },
  Texture: { place: "the bar's colour, Texture", set: () => expect(picker()).toContain('Choose…'), old: (own) => own },
}

/** A column by itself, and those a wall or a floor has along it. */
function alone(): HouseDoc {
  const house = docWith({})
  house.columns.c = { id: 'c', levelId: house.levels[0].id, at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
  return house
}
const wall = (bulge = 0) => {
  const house = docWith({ w: [0, 0, 8, 0], e: [8, 0, 8, 6], s: [8, 6, 0, 6], n: [0, 6, 0, 0] })
  house.walls.w.bulge = bulge
  return house
}
function floor(up: boolean): HouseDoc {
  const house = followedHouse()
  delete house.followers
  for (const id of ['x', 'y', 'z']) delete house.railings[id]
  house.voids = {}
  if (up) Object.assign(house.floors.f, { levelId: 'up', height: 0 })
  return house
}
const along = (house: HouseDoc, pair: FollowPair) => madeBy(house, pair, pair === 'wall-columns' ? 'w' : 'f')

const HOUSES: Record<string, HouseDoc> = {
  column: alone(),
  'wall, made by Follow: Columns': along(wall(), 'wall-columns'),
  'wall under a pitched roof, made by Follow: Columns': along(wall(), 'wall-columns'),
  'wall, curved, made by Follow: Columns': along(wall(1), 'wall-columns'),
  'wall, edit mode, made by Follow: Columns': along(wall(), 'wall-columns'),
  'drawn floor, made by Follow: Columns': along(floor(false), 'floor-columns'),
  'drawn floor upstairs, made by Follow: Columns': along(floor(true), 'floor-columns'),
}
const IN_THE_HAND = 'in the hand: column'

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

allViewsOf('columns', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({ houses: HOUSES, of: mine, now: column, open: (house) => open(house, { kind: 'column', id: mine(house).id }), settings: SETTINGS, loose: FIRST_ROWS })

describe('a column in the hand', () => {
  beforeEach(() => {
    open(alone())
    useUI.getState().setColumnSettings(useUI.getInitialState().columnSettings)
  })
  const placed = () => columnToPlace(doc(), doc().levels[0].id, { x: 2, z: 2 }, useUI.getState().columnSettings, 'n')

  it.each(LISTS[IN_THE_HAND]['card: Section'])('Section: %s, a picture', (option) => {
    takePart('column')
    pickNew('column', option.toLowerCase())
    expect(placed()).toMatchObject({ section: option.toLowerCase() })
  })

  // Rule 12: nothing of it is asked before placing.
  it('its width and height are set on the placed one, which the next takes after', () => {
    expect(Object.keys(LISTS[IN_THE_HAND]).sort()).toEqual(['card: Height', 'card: Section', 'card: Width'])
    useHouse.getState().commit('Resize column', (draft) => void Object.assign(draft.columns.c, { width: 0.35, height: 2.4 }))
    expect(placed()).toMatchObject({ section: 'square', width: 0.35, height: 2.4 })
  })

  it('a picture given to one that stands is no reason for the next to be that', () => {
    setColumnSection('c', 'round')
    expect(placed()).toMatchObject({ section: 'square' })
  })
})
