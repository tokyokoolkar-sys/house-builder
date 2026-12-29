// SPEC v57 rule 36 for rooms: every setting their card of v56 had can still be reached (settingsKit).
import { expect, it, vi } from 'vitest'
import { FLOOR_FINISH_KINDS, GROUND_LEVEL_ID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Finish, HouseDoc, RoomFinish, RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { nameRoom, selectedName } from '../rooms/roomLabels'
import { docWith } from '../walls/testDocs'
import { partRecord } from './kinds'
import { SelectionBar } from './SelectionBar'
import { pickColour, pickFinish, pickTexture, withColour, withFinish, withTexture } from './settingsColours'
import { allViewsOf, FIRST_ROWS, LISTS, testCards, type Loose, type Setting } from './settingsKit'
import { markup, open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const AT: RoomSelection = { kind: 'room', id: 'r', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 } }
/** The house keeps nothing of a room until something is set. */
const room = (): RoomFinish => doc().rooms.r

type Plane = 'floor' | 'ceiling'
/** The ceiling is there where another storey is above; of the finishes each has its own. */
const plane = (option = ''): Plane => (doc().levels.length > 1 && !(FLOOR_FINISH_KINDS as readonly string[]).includes(option.toLowerCase()) ? 'ceiling' : 'floor')
const SWATCH = { floor: 'Floor', ceiling: 'Ceiling' }
const change = (own: RoomFinish, which: Plane, to: (finish: Finish<string>) => Finish<string>): RoomFinish => ({ ...own, [which]: to(own[which]!) })

const SETTINGS: Record<string, Setting<RoomFinish>> = {
  Part: {
    place: 'the bar, a colour for each',
    set: (option) => pickColour(option, '(colours)'),
    old: (own, option) => change(own, option.toLowerCase() as Plane, (finish) => withColour(finish, '(colours)')),
  },
  Finish: {
    place: "the bar's colours, Finish",
    set: (option) => pickFinish(SWATCH[plane(option)], option),
    old: (own, option) => change(own, plane(option), (finish) => withFinish(finish, plane(option) === 'floor' ? 'floor' : 'wall', option)),
  },
  Colour: { place: "the bar's colours", set: (option) => pickColour(SWATCH[plane()], option), old: (own, option) => change(own, plane(), (finish) => withColour(finish, option)) },
  Texture: { place: "the bar's colours, Texture", set: (option) => pickTexture(SWATCH[plane()], option), old: (own) => change(own, plane(), withTexture) },
}

const LOOSE: Record<string, Loose<RoomFinish>> = {
  Repeat: FIRST_ROWS.Repeat,
  'Save as part': FIRST_ROWS['Save as part'],
  Add: FIRST_ROWS.Add,
  'Room name <text>': { place: () => `<button>${/aria-label="Room name"/.test(markup(<SelectionBar />)) ? 'typed' : ''}</button>`, name: 'typed' },
}

function house(storeys: number): HouseDoc {
  const made = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
  if (storeys > 1) made.levels.push({ id: 'up', height: 3 })
  made.rooms.r = { id: 'r', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 }, floor: { kind: 'tile', color: 'sand' }, ceiling: DEFAULT_FINISH.wall() }
  return made
}
const HOUSES: Record<string, HouseDoc> = { room: house(2), 'room upstairs': house(1) }
const IN_THE_HAND = 'in the hand: room'

allViewsOf('rooms', [...Object.keys(HOUSES), IN_THE_HAND])
testCards({ houses: HOUSES, of: (made) => made.rooms.r, now: room, open: (made) => open(made, AT), settings: SETTINGS, loose: LOOSE })

it('a name typed there is the room’s', () => {
  open(house(1), AT)
  expect(nameRoom(useUI.getState().selection as RoomSelection, 'Kitchen')).toBe(true)
  expect(selectedName(doc(), AT)).toBe('Kitchen')
  expect(markup(<SelectionBar />)).toContain('value="Kitchen"')
})

it('Turn of a room in the hand is a button for a finger, beside its line (hand.test)', () => {
  expect(LISTS[IN_THE_HAND].card).toEqual(['Turn'])
  expect(partRecord('room')?.useKeys).toBeDefined()
})
