// SPEC v57 rule 36 for drawn floors and the openings in them: every setting their cards of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patched } from '../../core/editEach'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, FollowPair, HouseDoc, Id } from '../../core/types'
import { subscribeToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { numberOf } from '../../scene/arrowTestKit'
import { FloorArrows } from '../floors/FloorArrows'
import { unlink } from '../follow/followEdit'
import { railingsForFreeEdges } from '../railings/railingEdit'
import { at, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { loadCatalog } from '../catalog/catalogList'
import { GROUND_REFUSAL } from '../voids/voidEdits'
import { useFloorDraft } from '../floors/floorDraft'
import { useBar } from './barState'
import { takePart } from './barStore'
import { pickNew } from './looks'
import { shown } from './settingsButtons'
import { pickColour, pickFinish, pickTexture, pressTexture, swatch, textured, typeScale, withColour, withFinish, withTexture } from './settingsColours'
import { addAlong, followLine, followerIn, madeBy, more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, LISTS, pressIn, testCards, testNames, typeIn, type Loose, type Setting } from './settingsKit'
import { Strip } from './Strip'
import { barHouse, markup, names, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const mine = (house: HouseDoc) => Object.values(house.floors).at(-1)!
const floor = () => mine(doc())

let rig: Rig | null = null
/** What the top is called in the bar: a flat floor is all top. */
const top = () => (floor().height === 0 ? 'Floor' : 'Top')
const wearing = (own: FloorShape): Partial<FloorShape> => ({ finish: textured(own.finish) })
const finish = (own: FloorShape, change: (finish: FloorShape['finish']) => FloorShape['finish']): FloorShape => ({ ...own, finish: change(own.finish) })

/** One that follows has its source's outline, and these lines were there once it was unlinked (SPEC v48 rule 5). */
function free(): void {
  const { follower } = floor()
  if (follower) unlink(follower)
}
const freed = (own: FloorShape, change: Partial<FloorShape>): FloorShape => patched(own, { follower: undefined, ...change })

/** A line of the floor that another floor makes over itself: on that one. */
const ofTheFloorOver = (group: string): Setting<FloorShape> => ({
  place: 'More of the floor it makes',
  set(option) {
    const before = doc()
    addAlong({ kind: 'floor', id: floor().id }, 'Floor above')
    const over = followerIn(doc(), floor())!
    expect(followLine(over, group, option)).toBe(true)
    useHouse.setState({ doc: before })
  },
  old: (own) => own,
})

const SETTINGS: Record<string, Setting<FloorShape>> = {
  Height: {
    place: 'its handle, height',
    async set() {
      rig = await mountScene(<FloorArrows />)
      await act(async () => numberOf('height').ask(0.7))
    },
    old: (own) => ({ ...own, height: 0.7 }),
  },
  Part: {
    place: "the bar's two colours",
    set: (option) => pickFinish(option, 'Stone'),
    old: (own, option) => (option === 'Top' ? finish(own, (now) => withFinish(now, 'floor', 'Stone')) : { ...own, sideFinish: withFinish(own.sideFinish, 'wall', 'Stone') }),
  },
  Finish: {
    place: "the bar's colours, Finish",
    // The last three are what a wall wears, and so do the sides.
    set: (option) => pickFinish(['Plaster', 'Brick', 'Wood'].includes(option) ? 'Sides' : top(), option),
    old: (own, option) => (['Plaster', 'Brick', 'Wood'].includes(option) ? { ...own, sideFinish: withFinish(own.sideFinish, 'wall', option) } : finish(own, (now) => withFinish(now, 'floor', option))),
  },
  Colour: { place: "the bar's colour", set: (option) => pickColour(top(), option), old: (own, option) => finish(own, (now) => withColour(now, option)) },
  Texture: { place: "the bar's colour, Texture", set: (option) => pickTexture(top(), option), old: (own) => finish(own, withTexture) },
  'Hex tiling': {
    place: "the bar's colour, Texture",
    ready: wearing,
    async set(option) {
      // This one is so at first.
      if (option === 'On') await pressTexture(top(), 'Off')
      await pressTexture(top(), option)
    },
    old: (own, option) => finish(own, (now) => textured(now, { hex: option === 'On' })),
  },
  Scale: { place: "the bar's colour, Scale", ready: wearing, set: () => typeScale(top(), 2), old: (own) => finish(own, (now) => textured(now, { scale: 2 })) },
  Points: {
    place: 'More, Corners',
    ready: (own) => (own.follower ? {} : { smooth: [true, ...own.nodes.slice(1).map(() => false)] }),
    set(option) {
      free()
      pressIn(more(), 'Corners', option === 'All points smooth' ? 'Smooth' : 'Sharp')
    },
    old: (own, option) => freed(own, { smooth: option === 'All points smooth' ? own.nodes.map(() => true) : undefined }),
  },
  'Smooth blend': {
    place: 'More, Smooth blend',
    ready: (own) => (own.follower ? {} : { smoothBlend: true }),
    set(option) {
      free()
      pressIn(more(), 'Smooth blend', option)
    },
    old: (own, option) => freed(own, { smoothBlend: option === 'On' ? true : undefined }),
  },
  Roundness: {
    place: 'More, Roundness',
    set() {
      free()
      pressIn(more(), 'Smooth blend', 'On')
      typeIn(more(), 'Roundness', 0.6)
    },
    old: (own) => freed(own, { smoothBlend: true, roundness: 0.6 }),
  },
  'Follows: Floor': ofTheFloorOver('Follows: Floor'),
  Inset: ofTheFloorOver('Inset'),
}

const LOOSE: Record<string, Loose<FloorShape>> = {
  ...FIRST_ROWS,
  'Railing on free edges': {
    place: 'more',
    name: 'On free edges',
    press() {
      const { id } = floor()
      const made = railingsForFreeEdges(doc(), [{ kind: 'floor', id }])
      if (shown(more()).press('On free edges') === false) return expect(typeof made).toBe('string')
      expect(Object.values(doc().railings).map(({ nodes }) => nodes)).toEqual((made as Exclude<typeof made, string>).map(({ nodes }) => nodes))
    },
  },
  'Turn 90°': {
    place: () => swatch(top()).html(),
    ready: { finish: textured(DEFAULT_FINISH.floor('oak')) },
    press() {
      const before = floor().finish
      swatch(top()).press('Turn 90°')
      expect(floor().finish).toEqual(textured(before, { turn: 1 }))
    },
  },
  Remove: {
    place: () => swatch(top()).html(),
    ready: { finish: textured(DEFAULT_FINISH.floor('oak')) },
    press() {
      swatch(top()).press('Remove')
      expect(floor().finish).toEqual(DEFAULT_FINISH.floor('oak'))
    },
  },
}

/** One drawn floor: a platform on the ground, or flat upstairs. A storey is over each, for the floor it makes there. */
function drawn(up: boolean): HouseDoc {
  const house = docWith({})
  house.levels.push({ id: 'up', height: 3 }, { id: 'top', height: 3 })
  house.floors.f = {
    id: 'f',
    levelId: up ? 'up' : house.levels[0].id,
    nodes: [at(-2, -1), at(2, -1), at(2, 1), at(-2, 1)],
    finish: DEFAULT_FINISH.floor('oak'),
    height: up ? 0 : 0.5,
    sideFinish: DEFAULT_FINISH.wall(),
  }
  return house
}
const wall = (bulge = 0): HouseDoc => {
  const house = docWith({ w: [0, 0, 6, 0] })
  house.levels.push({ id: 'up', height: 3 })
  house.walls.w.bulge = bulge
  return house
}
const along = (house: HouseDoc, pair: FollowPair, source: Id) => madeBy(house, pair, source)

const HOUSES: Record<string, HouseDoc> = {
  'wall, made by Follow: Floor': along(wall(), 'wall-floor', 'w'),
  'wall under a pitched roof, made by Follow: Floor': along(wall(), 'wall-floor', 'w'),
  'wall, curved, made by Follow: Floor': along(wall(1), 'wall-floor', 'w'),
  'wall, edit mode, made by Follow: Floor': along(wall(), 'wall-floor', 'w'),
  'drawn floor': drawn(false),
  'drawn floor, made by Follow: Floor above': along(drawn(false), 'floor-floor', 'f'),
  'drawn floor upstairs': drawn(true),
}
const OPENING = 'opening in a floor'

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

const IN_THE_HAND = ['in the hand: floor', 'in the hand upstairs: floor'] as const

allViewsOf('floors', [...Object.keys(HOUSES), OPENING, ...IN_THE_HAND])

const CARDS = { houses: HOUSES, of: mine, now: floor, settings: SETTINGS, loose: LOOSE }

testCards({
  ...CARDS,
  open(house, view) {
    open(house, { kind: 'floor', id: mine(house).id })
    useUI.setState({ activeLevelId: mine(house).levelId, editing: view.includes('edit mode') })
  },
})
testCards({
  ...CARDS,
  houses: { 'drawn floor': drawn(false) },
  again: 'seen from the storey above',
  open(house) {
    open(house, { kind: 'floor', id: 'f' })
    useUI.setState({ activeLevelId: 'up' })
  },
})

describe('an opening in a floor, which had its bar already', () => {
  const of = { kind: 'void', id: 'v' } as const
  // The names of a railing that wears a texture are there only then.
  const worn = () => {
    open(barHouse({ hole: { railingFinish: textured(DEFAULT_FINISH.steel()) } }), of)
    return swatch('Railing').html()
  }
  beforeEach(() => loadCatalog())
  it('has every name it had', () => testNames(OPENING, () => open(barHouse(), of), { bar: worn }))
})

describe.each(IN_THE_HAND)('%s', (view) => {
  const list = LISTS[view] as Record<string, readonly string[]>
  const ui = () => useUI.getState()
  const press = (name: string) => shown(<Strip />).press(name)
  const REACHES: Record<string, string> = { Floor: 'By corners', Room: 'One room' }
  const OPENINGS: Record<string, string> = { Void: 'Opening, by corners', Points: 'Opening, by corners', Circle: 'Opening, round' }
  const edited = (change: Partial<FloorShape>) => useHouse.getState().commit('Edit floor', (draft) => void Object.assign(draft.floors.f, change))

  /** By the name of the row it was in. */
  const ROWS: Record<string, (option: string) => void> = {
    'card: Mode'(option) {
      if (option === 'Void') return ROWS['card: Shape'](option)
      press(REACHES[option])
      expect([ui().floorMode, useBar.getState().choice]).toEqual(['floor', option === 'Room' ? 'room' : 'corners'])
    },
    // On the ground these are grey, with the reason that the tool gave once it was used there.
    'card: Shape'(option) {
      if (!view.includes('upstairs')) {
        expect(shown(<Strip />).html()).toContain(OPENINGS[option])
        return
      }
      press(OPENINGS[option])
      expect([ui().floorMode, ui().voidShape]).toEqual(['void', option === 'Circle' ? 'circle' : 'points'])
    },
    'card: Finish'(option) {
      press(option)
      expect([ui().floorMode, ui().floorMaterial]).toEqual(['floor', option.toLowerCase()])
    },
    'card: Glass': (option) => ROWS['card: Finish'](option),
    'card: Rooms below'() {
      press('Whole storey')
      expect(useBar.getState().choice).toBe('storey')
    },
    // A ground is Garden's.
    'card: Ground'(option) {
      takePart('garden')
      press(option)
      expect([ui().tool, ui().floorMaterial]).toEqual(['floor', option.toLowerCase()])
    },
    // Rule 12: these two are set on the placed one, which the next takes after.
    'card: Points'(option) {
      edited({ smooth: option === 'Smooth' ? undefined : [true, true, true, true] })
      ui().setTool('select')
      ui().setSelection({ kind: 'floor', id: 'f' })
      pressIn(more(), 'Corners', option)
      expect(ui().floorDrawSmooth).toBe(option === 'Smooth')
    },
    'card: Height'() {
      edited({ height: 0.7 })
      expect(ui().floorSettings.height).toBe(0.7)
    },
    card(option) {
      const heard = vi.fn()
      const off = (['Enter', 'Backspace', 'Escape'] as const).map((key) => subscribeToolKey(key, () => (heard(key), true)))
      useFloorDraft.setState({ drawing: true })
      press(option)
      off.forEach((stop) => stop())
      useFloorDraft.setState({ drawing: false })
      expect(heard).toHaveBeenCalledExactlyOnceWith({ Done: 'Enter', Back: 'Backspace', Cancel: 'Escape' }[option])
    },
  }

  beforeEach(() => {
    open(drawn(view.includes('upstairs')))
    useUI.setState({ activeLevelId: view.includes('upstairs') ? 'up' : doc().levels[0].id, floorSettings: useUI.getInitialState().floorSettings, floorDrawSmooth: false })
    takePart('floor')
    press('Oak')
  })

  it.each(Object.entries(list).flatMap(([row, options]) => options.map((option) => [row, option] as const)))('%s, %s', (row, option) => ROWS[row](option))
})

it('an opening is grey on the ground and says why, and not upstairs', () => {
  open(drawn(true))
  useUI.setState({ activeLevelId: doc().levels[0].id })
  takePart('floor')
  const grey = () => [...markup(<Strip />).matchAll(/data-look="(opening[^"]+)"[^>]*aria-disabled="true"/g)].map(([, look]) => look)
  expect(grey()).toEqual(['opening:round', 'opening:corners'])
  expect(markup(<Strip />)).toContain(GROUND_REFUSAL)
  useUI.setState({ activeLevelId: 'up' })
  expect(grey()).toEqual([])
})

it('what one click takes is asked of a floor, not of an opening', () => {
  open(drawn(true))
  takePart('floor')
  pickNew('floor', 'tile')
  expect(names(markup(<Strip />))).toEqual(expect.arrayContaining(['One room', 'Whole storey', 'By corners']))
  pickNew('floor', 'opening:round')
  expect(names(markup(<Strip />))).not.toContain('One room')
})
