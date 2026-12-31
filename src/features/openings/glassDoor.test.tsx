// SPEC v57 rules 48 to 55: the glass door that swings: when an opening is one, how it is made one, and what it is made of.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { copyText, pasteText } from '../../core/clipboard'
import { patched } from '../../core/editEach'
import { DEFAULT_FINISH, resolveColor } from '../../core/finishes'
import { addLevel, setLevelHeight } from '../../core/levels'
import { swings } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { listFlagged } from '../../core/visibility'
import { pickNew } from '../bar/looks'
import { opening as openingBar } from '../bar/kinds/opening'
import { OpeningMore } from '../bar/OpeningMore'
import { DOOR_SPECS, WINDOW_SPECS } from '../bar/partPictures'
import { partLabel, type Target } from '../paint/brush'
import { openingOutlines } from '../repeat/partPlan'
import { bendWall, insertWalls, raiseWall, type InsertResult } from '../walls/graph'
import { moveJunction } from '../walls/junction'
import { at, docWith } from '../walls/testDocs'
import { setWallHeight } from '../walls/wallHeight'
import { openingsAs, placedOf } from './changed'
import { cornerSnapped } from './cornerSnap'
import { changeOpenings, editOpeningGlass, editOpeningGlazing, patchOpenings, pictureOpenings } from './edit'
import { ghostLook } from './ghostParts'
import { leafOf } from './glassDoor'
import { meshSize } from './handles'
import { lookOfOpening, pictured, picturesOf, slidesIn, type OpeningLook } from './openingLook'
import { openingSite, type OpeningPart } from './openingModel'
import { DOORS_AHEAD } from './OpeningsAhead'
import { FIRST_OPENINGS, useOpeningSettings } from './openingSettings'
import { openingToPlace, placeOpeningAt } from './placeOpening'
import { paneLimits } from './panesShown'
import { drawnParts } from './slidingDoor'
import { standingOf } from './runs'
import { brokenText, overLimitText, placeProblem, reachOf } from './stand'
import { bentOpeningParts } from './bentOpening'
import { wallLine } from './runLine'

const BLOCKS = { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } as const
const SWING = DOOR_SPECS.swing
const LOOKS = [...picturesOf('door'), ...picturesOf('window')].map(({ look }) => look)

const opening = (patch: Partial<Opening> = {}): Opening => ({ id: 'o', wallId: 'w', offset: 5, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(SWING), ...patch })
/** One in the middle of a wall 10 m long and 3 m high. */
function house(patch: Partial<Opening> = {}): HouseDoc {
  const doc = docWith({ w: [0, 0, 10, 0] })
  doc.levels[0].height = 3
  doc.openings.o = opening(patch)
  return doc
}
const load = (doc: HouseDoc) => {
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [], viewing: null, tool: 'select', editing: true, selection: { kind: 'opening', id: 'o' }, selected: [] })
}
const now = () => useHouse.getState().doc
const own = () => now().openings.o
const problemNow = () => overLimitText(now(), own()) ?? placeProblem(now(), own(), 'o')
const messages = () => useUI.getState().toasts.map(({ message }) => message)
const labels = () => useHouse.getState().past.map(({ label }) => label)

const html = (component: ReactElement): string => {
  // A server render reads each store's first state, so the current one is poured into it for the render.
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(component)
  restore.forEach((undo) => undo())
  return markup
}

beforeEach(() => {
  load(house())
  useOpeningSettings.setState({ ...structuredClone(FIRST_OPENINGS), hand: null })
})

describe('when it is one (rule 50)', () => {
  const lookAt = (patch: Partial<Opening>) => lookOfOpening(house(patch), 'o')

  it.each<[string, Partial<Opening>, OpeningLook]>([
    ['as its picture lays it', {}, 'door:swing'],
    ['1.8 m high and 0.6 m wide', { height: 1.8, width: 0.6 }, 'door:swing'],
    ['a centimetre lower', { height: 1.79 }, 'window:tall'],
    ['a centimetre narrower', { width: 0.59 }, 'window:tall'],
    ['up to the top of its wall, which it may reach', { height: 3 }, 'door:swing'],
    ['past that top', { height: 3.2 }, 'window:glassWall'],
    ['2 cm up', { sill: 0.02 }, 'window:tall'],
    ['arched', { shape: 'arch' }, 'window:arch'],
    ['of glass blocks', { glass: BLOCKS }, 'window:tall'],
    ['wide', { width: 4 }, 'door:swing'],
    ['set to slide', { glazing: 'sliding' }, 'door:glass'],
  ])('%s', (_, patch, look) => {
    expect(lookAt(patch)).toBe(look)
    // Drawn as it is named.
    const doc = house(patch)
    expect(slidesIn(doc, doc.walls.w, doc.openings.o)).toBe(look === 'door:swing' ? 'swings' : look === 'door:glass')
  })

  it('a door of wood so set stays a Door', () => {
    expect(lookAt({ ...DOOR_SPECS.door, glazing: 'hinged' })).toBe('door:door')
  })

  it('made too low it is a window, and a glass door again when it is as high as before, with nothing set anew', () => {
    const height = (metres: number) => changeOpenings('Resize', 'o', (one) => ({ ...placedOf(one), spec: { ...placedOf(one).spec, height: metres } }))
    height(1.5)
    expect(lookOfOpening(now(), 'o')).toBe('window:tall')
    height(2.1)
    expect(own()).toEqual(opening())
    expect(lookOfOpening(now(), 'o')).toBe('door:swing')
  })
})

describe('made one by its picture (rules 48 and 49)', () => {
  it('stands in the strip of Door between Double and Sliding, as Glass door', () => {
    expect(picturesOf('door').map(({ caption }) => caption)).toEqual(['Door', 'Double', 'Glass door', 'Sliding', 'Arch', 'Open doorway'])
    expect(SWING).toMatchObject({ width: 0.9, height: 2.1, sill: 0, panes: { across: 1, down: 1 }, glazing: 'hinged' })
  })

  it('the picture sets it to swing, and every other takes that away, in one step each', () => {
    for (const from of LOOKS) {
      load(house({ ...(from.startsWith('door:') ? DOOR_SPECS[from.slice(5) as 'door'] : WINDOW_SPECS[from.slice(7) as 'small']) }))
      if (from !== 'door:swing') load({ ...now(), openings: { o: patched(own(), { glazing: undefined }) } })
      pictureOpenings('o', 'door:swing')
      expect([from, own().glazing, lookOfOpening(now(), 'o')]).toEqual([from, 'hinged', 'door:swing'])
      expect(labels()).toHaveLength(from === 'door:swing' ? 0 : 1)
    }
    for (const to of LOOKS.filter((look) => look !== 'door:swing'))
      for (const start of [{}, { height: 1.2 }, { shape: 'arch' }] as Partial<Opening>[]) {
        load(house(start))
        pictureOpenings('o', to)
        expect([to, start, own().glazing, lookOfOpening(now(), 'o')]).toEqual([to, start, undefined, to])
        useHouse.getState().undo()
        expect(own().glazing).toBe('hinged')
      }
  })

  it('glass blocks do not swing: the door comes in clear glass, by the picture and by Swinging in More', () => {
    for (const make of [() => pictureOpenings('o', 'door:swing'), () => editOpeningGlazing('o', 'hinged')])
      for (const glazing of [undefined, 'hinged', 'sliding'] as const) {
        load(house({ glazing, glass: BLOCKS }))
        make()
        expect([own().glass, own().glazing, lookOfOpening(now(), 'o')]).toEqual([undefined, 'hinged', 'door:swing'])
        useHouse.getState().undo()
        expect(own().glass).toEqual(BLOCKS)
      }
  })

  it('other glass stays as it is', () => {
    const glass = { pattern: 'ribs', size: 0.03, tint: 'grey', roughness: 0.2 } as const
    load(house({ glazing: undefined, glass }))
    pictureOpenings('o', 'door:swing')
    expect(own()).toMatchObject({ glass, glazing: 'hinged' })
  })

  it('is refused, with the reason, in a wall too low for it', () => {
    const doc = house({ ...WINDOW_SPECS.small, height: 0.8, sill: 0.5, glazing: undefined })
    doc.walls.w.low = 2
    expect(pictured(doc, doc.openings.o, 'door:swing')).toBe('Too tall: the top may reach 2 m here')
  })
})

describe('placed new (rule 49)', () => {
  let at = 0
  const placed = (): Opening => {
    const before = new Set(Object.keys(now().openings))
    placeOpeningAt('w', (at += 2))
    return Object.values(now().openings).find(({ id }) => !before.has(id))!
  }
  beforeEach(() => {
    at = 0
    const doc = docWith({ w: [0, 0, 60, 0] })
    doc.openings.o = opening({ offset: 50, glazing: undefined })
    load(doc)
  })

  it('by its own picture it swings, white, and what the hand shows is what is placed', () => {
    pickNew('door', 'door:swing')
    const shown = openingToPlace(now(), 'w', 2)!
    expect(slidesIn(now(), now().walls.w, shown)).toBe('swings')
    const door = placed()
    expect(door).toMatchObject({ glazing: 'hinged', width: 0.9, height: 2.1, sill: 0, panes: { across: 1, down: 1 }, frame: DEFAULT_FINISH.frame('classic') })
    expect(labels()).toEqual(['Place glass door'])
  })

  it('no other picture places one, also after one was made of a thing by hand, or one was in the hand', () => {
    editOpeningGlazing('o', 'hinged')
    expect(own().glazing).toBe('hinged')
    patchOpenings('o', { height: 1.2 })
    editOpeningGlazing('o', 'sliding')
    expect(useOpeningSettings.getState().window.used.glazing).toBeUndefined()
    for (const look of LOOKS) {
      pickNew('door', 'door:swing')
      pickNew(look.startsWith('door:') ? 'door' : 'window', look)
      expect([look, placed().glazing]).toEqual([look, look === 'door:swing' ? 'hinged' : undefined])
      at += 2
    }
  })

  it('made a window by its height and set to swing by hand, it does not make the next window swing', () => {
    load(Object.assign(docWith({ w: [0, 0, 60, 0] }), { openings: { o: opening({ offset: 50, glazing: 'fixed', height: 1.2, shape: 'arch' }) } }))
    useHouse.getState().commit('Edit', (draft) => void (draft.openings.o.glazing = 'hinged'))
    expect(useOpeningSettings.getState().window.used.glazing).toBeUndefined()
  })

  it('with blocks used last by a Door it comes in clear glass', () => {
    useOpeningSettings.setState((all) => ({ door: { ...all.door, used: { ...all.door.used, glass: BLOCKS } } }))
    pickNew('door', 'door:swing')
    expect(placed()).toMatchObject({ glazing: 'hinged' })
    expect(Object.values(now().openings).at(-1)!.glass).toBeUndefined()
  })

  it('copied alone and pasted it swings, its preview too', () => {
    editOpeningGlazing('o', 'hinged')
    pasteText(copyText(now(), [{ kind: 'opening', id: 'o' }])!.text)
    expect(slidesIn(now(), now().walls.w, openingToPlace(now(), 'w', 2)!)).toBe('swings')
    expect(placed().glazing).toBe('hinged')
  })
})

describe('where it cannot be (rules 50 and 54)', () => {
  function corner(): HouseDoc {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 4] })
    const half = { ...SWING, glazing: undefined, width: 1.2 }
    doc.openings.o = opening({ ...half, offset: 3.4 })
    doc.openings.b = opening({ ...half, id: 'b', wallId: 'v', offset: 0.6 })
    for (const one of Object.values(doc.openings)) delete one.glazing
    return doc
  }
  /** Two storeys with a wall each, and a window up through the floor between them. */
  function storeys(patch: Partial<Opening> = {}): HouseDoc {
    const doc = docWith({ w: [0, 0, 10, 0], up: [0, 0, 10, 0] })
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'up', height: 3 }]
    doc.walls.up.levelId = 'up'
    doc.openings.o = opening({ height: 5, ...patch })
    return doc
  }

  /** What the button Swinging says and whether it can be pressed. */
  const swinging = (ids: string | readonly string[] = 'o') => {
    const which = typeof ids === 'string' ? { id: ids } : { ids, id: ids[ids.length - 1] }
    const button = html(<OpeningMore {...(which as { id: string })} />).match(/<button[^>]*>Swinging<\/button>/)?.[0]
    return button && { grey: /disabled/.test(button), why: button.match(/title="([^"]*)"/)?.[1] }
  }

  it.each<[string, () => HouseDoc, string]>([
    ['at a corner', corner, 'A glass door does not go round a corner'],
    ['up through a floor', () => storeys({ glazing: undefined }), 'Too tall: the top may reach 3 m here'],
    ['off the floor', () => house({ glazing: undefined, sill: 0.2 }), 'A glass door stands on the floor'],
    ['too low', () => house({ glazing: undefined, height: 1.7 }), 'A glass door is at least 1.8 m high'],
    ['too narrow', () => house({ glazing: undefined, width: 0.5 }), 'A glass door is at least 60 cm wide'],
    ['arched', () => house({ glazing: undefined, shape: 'arch' }), 'Only glass with a straight top swings'],
  ])('%s: Swinging is grey and says why, and asked all the same it changes nothing and says the same', (_, make, why) => {
    load(make())
    const before = now()
    expect(swinging()).toEqual({ grey: true, why })
    editOpeningGlazing('o', 'hinged')
    expect(now()).toBe(before)
    expect(messages()).toEqual([why])
  })

  it('where it can be, it is not grey; of several only where none can', () => {
    const doc = house({ glazing: undefined })
    doc.openings.p = opening({ id: 'p', offset: 2, glazing: undefined, height: 1.2 })
    doc.openings.q = opening({ id: 'q', offset: 8, glazing: undefined, height: 1.3 })
    load(doc)
    expect(swinging()).toEqual({ grey: false, why: undefined })
    expect(swinging(['o', 'p'])).toEqual({ grey: false, why: undefined })
    expect(swinging(['p', 'q'])).toMatchObject({ grey: true })
    editOpeningGlazing(['p', 'o'], 'hinged')
    expect([own().glazing, now().openings.p.glazing]).toEqual(['hinged', undefined])
    expect(messages()).toEqual(['1 of 2 stays as it was: A glass door is at least 1.8 m high'])
    expect(labels()).toHaveLength(1)
  })

  it('at a corner its picture is grey and says so', () => {
    const { looks, says } = openingBar.thing!.pictures!.refused!(corner(), 'o')!
    expect(looks).toContain('door:swing')
    expect(says).toContain('Glass door: A glass door does not go round a corner')
  })

  it('it is not drawn to a corner, where glass is', () => {
    const doc = corner()
    doc.openings = {}
    const near = opening({ offset: 3.5 })
    expect(cornerSnapped(doc, near).offset).toBe(near.offset)
    expect(cornerSnapped(doc, { ...near, glazing: 'fixed' }).offset).not.toBe(near.offset)
  })

  it('it goes up through no floor, as no door does: pulled up it stops, where a window goes on', () => {
    const doc = storeys({ height: 2.1 })
    expect(reachOf(doc, doc.openings.o)).toBe(3)
    expect(reachOf(doc, { ...doc.openings.o, glazing: 'fixed' })).toBe(6.2)
    const taller = (one: Opening) => ({ ...placedOf(one), spec: { ...placedOf(one).spec, height: 5 } })
    expect(openingsAs(doc, ['o'], taller).refused.get('o')).toBe('Too tall: the top may reach 3 m here')
    doc.openings.o.glazing = 'fixed'
    expect(openingsAs(doc, ['o'], taller).refused.size).toBe(0)
    expect(standingOf(doc, opening({ height: 5 })).carriers).toHaveLength(1)
  })

  it('nor does it become one there by its picture, which has a height of its own', () => {
    const doc = storeys({ glazing: 'fixed' })
    const { openings, refused } = openingsAs(doc, ['o'], (one, all) => pictured(all, one, 'door:swing'))
    expect(refused.size).toBe(0)
    expect(openings[0]).toMatchObject({ height: 2.1, glazing: 'hinged' })
  })
})

describe('changed in More (rule 54)', () => {
  it.each([
    [1, 3, { across: 1, down: 4 }],
    [1.2, 3, { across: 1, down: 4 }],
    [1.21, 3, { across: 2, down: 4 }],
    [3, 5, { across: 2, down: 4 }],
  ])('%s m wide with %s panes across: one in each leaf, and to Sliding as many panels as its picture has', (width, across, slid) => {
    load(house({ glazing: undefined, width, height: 2.4, panes: { across, down: 4 } }))
    const before = own()
    editOpeningGlazing('o', 'hinged')
    expect(own()).toEqual({ ...before, glazing: 'hinged', panes: { across: 1, down: 4 } })
    expect(labels()).toHaveLength(1)
    editOpeningGlazing('o', 'sliding')
    expect(own()).toMatchObject({ width, height: 2.4, panes: slid })
    expect(own()).not.toHaveProperty('glazing')
    expect(labels()).toHaveLength(2)
  })

  it('Panes offers what one leaf has room for, and Swinging is the lit one', () => {
    const most = (patch: Partial<Opening>) => {
      load(house(patch))
      const [across] = html(<OpeningMore id="o" />).split('Panes down')
      return [...across.split('Panes across')[1].matchAll(/<button([^>]*)>(\d+)<\/button>/g)].filter(([, how]) => !how.includes('disabled')).length
    }
    expect(most({ width: 1.22 })).toBe(most({ width: 0.61 }))
    expect(most({ width: 1.22 })).toBeLessThan(most({ width: 1.22, glazing: 'fixed' }))
    load(house())
    expect(html(<OpeningMore id="o" />)).toMatch(/aria-pressed="true"[^>]*>Swinging<\/button>/)
  })

  it('to Fixed the panes stay, and the same choice again is no step', () => {
    load(house({ panes: { across: 3, down: 2 } }))
    editOpeningGlazing('o', 'hinged')
    expect(own().panes).toEqual({ across: 3, down: 2 })
    expect(labels()).toEqual([])
    editOpeningGlazing('o', 'fixed')
    expect(own()).toMatchObject({ glazing: 'fixed', panes: { across: 3, down: 2 } })
    expect(labels()).toHaveLength(1)
  })

  it('given glass blocks it is a window that stands fixed, and a glass door again without them', () => {
    editOpeningGlass('o', BLOCKS)
    expect(lookOfOpening(now(), 'o')).toBe('window:tall')
    editOpeningGlass('o', { ...BLOCKS, pattern: 'none' })
    expect(lookOfOpening(now(), 'o')).toBe('door:swing')
  })

  it('without them again where it could not stand as a glass door, it stays the fixed window it was', () => {
    const clear = { ...BLOCKS, pattern: 'none' } as const
    // Up through the floor above, as a window may and a door may not.
    const tall = house({ height: 5, glass: BLOCKS })
    tall.levels.push({ id: 'l1', height: 3 })
    tall.walls.u = { ...structuredClone(tall.walls.w), id: 'u', levelId: 'l1' }
    // Its end at a corner.
    const atCorner = docWith({ w: [0, 0, 4, 0], s: [4, 0, 4, 4] })
    atCorner.openings.o = opening({ offset: 3.55, glass: BLOCKS })
    for (const doc of [tall, atCorner]) {
      load(doc)
      const on = () => standingOf(now(), own()).carriers.map(({ wall }) => wall.id)
      const before = on()
      expect(problemNow()).toBeNull()
      editOpeningGlass('o', clear)
      expect(own()).toMatchObject({ glass: clear, glazing: 'fixed' })
      expect(problemNow()).toBeNull()
      expect(on()).toEqual(before)
      expect(messages()).toEqual([])
      expect(labels()).toEqual(['Glass'])
    }
  })

  it('with blocks, Fixed in More is kept when the glass is clear again, and Sliding has two panels over 1.2 m', () => {
    load(house({ width: 1.8, glass: BLOCKS }))
    editOpeningGlazing('o', 'fixed')
    expect(own().glazing).toBe('fixed')
    editOpeningGlass('o', { ...BLOCKS, pattern: 'none' })
    expect(own().glazing).toBe('fixed')
    load(house({ width: 1.8, glass: BLOCKS }))
    editOpeningGlazing('o', 'sliding')
    expect(own()).toMatchObject({ glazing: 'sliding', panes: { across: 2, down: 1 } })
  })
})

describe('what it is made of (rules 51 to 53)', () => {
  const SITES = [0.05, 0.1, 0.15, 0.3].flatMap((thickness) => ([undefined, 'left', 'right'] as const).map((depth) => openingSite({ thickness, offset: 0 }, { depth })))
  const site = openingSite({ thickness: 0.15, offset: 0 }, { depth: undefined })
  const parts = (patch: Partial<OpeningSpec> = {}, flip = false, at = site, unit?: GlassUnit) => drawnParts({ ...SWING, ...patch }, flip, 'swings', at, [], unit)
  const of = (list: OpeningPart[], material: OpeningPart['material']) => list.filter((part) => part.material === material)
  const span = (part: OpeningPart, axis: 0 | 1 | 2) => {
    const half = (part.mesh ? meshSize(part.mesh)[axis] : part.size[axis]) / 2
    return [part.position[axis] - half, part.position[axis] + half]
  }
  /** The pieces of the leaves: as thick as a leaf. */
  const leafPieces = (list: OpeningPart[]) => of(list, 'frame').filter(({ size }) => Math.abs(size[2] - 0.04) < 1e-9)
  const uprights = (list: OpeningPart[]) => leafPieces(list).filter(({ size }) => size[1] > 1).sort((a, b) => a.position[0] - b.position[0])

  it.each([[0.6, 1], [0.9, 1], [1.2, 1], [1.21, 2], [1.8, 2], [4, 2]] as const)('%s m wide: %i leaves of one width, clear of the frame and of each other by a gap', (width, count) => {
    for (const style of ['classic', 'modern'] as const) {
      const inWall = style === 'modern' ? 0.03 : 0.05
      const stiles = uprights(parts({ width, style }))
      expect(stiles).toHaveLength(2 * count)
      expect(span(stiles[0], 0)[0]).toBeCloseTo(-width / 2 + inWall + 0.005, 9)
      expect(span(stiles.at(-1)!, 0)[1]).toBeCloseTo(width / 2 - inWall - 0.005, 9)
      if (count === 2) {
        expect(span(stiles[1], 0)[1]).toBeCloseTo(-0.0025, 9)
        expect(span(stiles[2], 0)[0]).toBeCloseTo(0.0025, 9)
      }
      // From 5 mm over the floor to the frame's head, as the leaf of a Door.
      for (const stile of stiles) expect(span(stile, 1)).toEqual([expect.closeTo(-1.05 + 0.005, 9), expect.closeTo(1.05 - inWall, 9)])
    }
  })

  it('uprights and top rail are 10 cm and the bottom rail 20, less on a narrow or a low leaf, and with the thin frame all four 4 cm', () => {
    const sizes = (patch: Partial<OpeningSpec>) => {
      const list = parts(patch)
      const rails = leafPieces(list).filter(({ size }) => size[1] < 1).sort((a, b) => a.position[1] - b.position[1])
      return [uprights(list)[0].size[0], rails.at(-1)!.size[1], rails[0].size[1]]
    }
    const near = (...all: number[]) => all.map((one) => expect.closeTo(one, 9))
    expect(sizes({})).toEqual(near(0.1, 0.1, 0.2))
    expect(sizes({ width: 0.6 })).toEqual(near(0.18 * 0.49, 0.18 * 0.49, 0.2))
    expect(sizes({ height: 1.8 / 1.2 })).toEqual(near(0.1, 0.1, 0.12 * (1.5 - 0.055)))
    expect(sizes({ style: 'modern' })).toEqual(near(0.04, 0.04, 0.04))
    expect(sizes({ width: 1.8, style: 'modern' })).toEqual(near(0.04, 0.04, 0.04))
  })

  it('hangs on the face flip says, as a Door does, and has no sill', () => {
    for (const at of SITES)
      for (const flip of [false, true]) {
        const wood = drawnParts(DOOR_SPECS.door, flip, false, at).find(({ material }) => material === 'leaf')!
        for (const piece of uprights(parts({}, flip, at))) expect(piece.position[2]).toBeCloseTo(wood.position[2], 9)
        // Nothing of the frame lies along the floor but the leaf's own rail.
        const low = of(parts({ width: 1.8 }, flip, at), 'frame').filter((part) => span(part, 1)[0] < -1.05 + 0.004)
        expect(low.map(({ size }) => size[0])).toEqual([0.05, 0.05])
      }
  })

  it('panes are bars in each leaf: across they lie between those that stand, and no two pieces share a face', () => {
    for (const style of ['classic', 'modern'] as const) {
      const list = parts({ width: 1.8, height: 2.4, panes: { across: 2, down: 3 }, style })
      // In each of two leaves one that stands, and two rows of two.
      const plain = parts({ width: 1.8, height: 2.4, style })
      expect(of(list, 'frame').length - of(plain, 'frame').length).toBe(2 * (1 + 2 * 2))
      const solid = of(list, 'frame')
      for (const [i, a] of solid.entries())
        for (const b of solid.slice(i + 1)) {
          const over = ([0, 1, 2] as const).map((axis) => Math.min(span(a, axis)[1], span(b, axis)[1]) - Math.max(span(a, axis)[0], span(b, axis)[0]))
          expect(over.every((metres) => metres > 1e-6)).toBe(false)
        }
    }
  })

  it('a leaf has no more bars than fit in it, and More offers as many', () => {
    const across = (width: number) => of(parts({ width, panes: { across: 12, down: 1 } }), 'frame').length - of(parts({ width }), 'frame').length
    expect(across(0.9)).toBeGreaterThan(0)
    for (const width of [0.6, 0.9, 1.2]) expect(across(width)).toBe(paneLimits(leafOf({ ...SWING, width })).across - 1)
    for (const width of [1.21, 1.8, 3]) expect(across(width)).toBe(2 * (paneLimits(leafOf({ ...SWING, width })).across - 1))
  })

  it('between its bars is always glass, however many are asked for, as in a window with that much of it', () => {
    for (const style of ['classic', 'modern'] as const) {
      const bar = style === 'modern' ? 0.02 : 0.04
      for (let width = 0.6; width < 4; width += 0.05) {
        const list = parts({ width, style, panes: { across: 12, down: 6 } })
        const [left, right] = uprights(list).map((part) => span(part, 0))
        const standing = of(list, 'frame').filter((part) => Math.abs(part.size[0] - bar) < 1e-9 && part.size[1] > 1 && part.position[0] < right[0]).sort((a, b) => a.position[0] - b.position[0])
        const edges = [left[1], ...standing.flatMap((part) => span(part, 0)), right[0]]
        for (let i = 0; i < edges.length; i += 2) expect(edges[i + 1] - edges[i], `${style} ${width.toFixed(2)}`).toBeGreaterThan(0.01)
        for (const part of list) expect(Math.min(...part.size)).toBeGreaterThan(1e-4)
      }
    }
  })

  it('the glass fits the leaf whatever its thickness, each pane with a key of its own', () => {
    for (const kind of ['thin', 'single', 'laminated', 'double', 'triple', 'block'] as const) {
      const list = parts({ width: 1.8, panes: { across: 2, down: 2 } }, false, site, { kind })
      const [front, back] = span(uprights(list)[0], 2)
      for (const part of list.filter((one) => !one.mesh && one.size[2] < 0.1)) {
        expect(span(part, 2)[0]).toBeGreaterThanOrEqual(front - 1e-9)
        expect(span(part, 2)[1]).toBeLessThanOrEqual(back + 1e-9)
      }
      const panes = of(list, 'glass').map(({ unit }) => unit!.paneKey)
      expect(new Set(panes).size).toBe(panes.length)
    }
  })

  it('the levers: on both faces of each leaf, 1 m up, in the middle of the upright and inside it, pointing to the hinges', () => {
    for (const flip of [false, true])
      for (const width of [0.6, 0.9, 1.21, 1.8]) {
        const list = parts({ width }, flip)
        const levers = of(list, 'brass')
        const stiles = uprights(list)
        expect(levers).toHaveLength(stiles.length)
        expect(levers.map(({ side }) => side).sort()).toEqual([...stiles.map((_, i) => (i % 2 ? 1 : -1))].sort())
        for (const lever of levers) {
          expect(lever.position[1] + 1.05).toBeCloseTo(1, 9)
          const on = stiles.find((stile) => Math.abs(stile.position[0] - lever.position[0]) < 1e-9)!
          expect(on).toBeDefined()
          // The plate, 4 cm wide, inside the upright.
          expect(on.size[0]).toBeGreaterThan(0.04 + 0.01)
          // It reaches further towards the hinges than away from them.
          const xs = lever.mesh!.positions.filter((_, i) => i % 3 === 0)
          const towards = Math.max(...xs) > -Math.min(...xs) ? 1 : -1
          const hinges = stiles.length === 4 ? Math.sign(lever.position[0]) : -Math.sign(lever.position[0])
          expect(towards).toBe(hinges)
        }
        // One leaf: on the same side as a Door's, turned round by R as that is.
        if (stiles.length === 2) {
          const wood = of(drawnParts({ ...DOOR_SPECS.door, width }, flip, false, site), 'brass')
          expect(Math.sign(levers[0].position[0])).toBe(Math.sign(wood[0].position[0]))
        }
      }
  })

  it('the thin frame has the steel bar instead, on the upright, and none where it is too low for one', () => {
    for (const width of [0.9, 1.8]) {
      const list = parts({ width, style: 'modern' })
      const bars = of(list, 'steel')
      expect([bars.length, of(list, 'brass').length]).toEqual([width > 1.2 ? 4 : 2, 0])
      for (const bar of bars) {
        expect(bar.position[1] + 1.05).toBeCloseTo(1, 9)
        expect(uprights(list).some((stile) => Math.abs(stile.position[0] - bar.position[0]) < 1e-9)).toBe(true)
      }
    }
    expect(of(parts({ height: 1.1, style: 'modern' }), 'steel')).toEqual([])
  })

  it('no light comes past a leaf: beside each jamb and where two meet the gap is one dark line on both faces', () => {
    for (const style of ['classic', 'modern'] as const)
      for (const flip of [false, true])
        for (const width of [0.6, 0.9, 1.21, 1.8, 3]) {
          const list = parts({ width, style }, flip)
          const posts = uprights(list)
          const leaf = posts[0]
          const jamb = width / 2 - (style === 'modern' ? 0.03 : 0.05)
          const middles = [-jamb + 0.0025, ...(width > 1.2 ? [0] : []), jamb - 0.0025]
          const fills = of(list, 'spacer').filter(({ size }) => size[1] > 1.9 && Math.abs(size[0] - 0.005) < 1e-9)
          const at = fills.map(({ position }) => position[0]).sort((p, q) => p - q)
          expect(at).toHaveLength(middles.length)
          at.forEach((x, i) => expect(x).toBeCloseTo(middles[i], 9))
          for (const fill of fills) {
            // From side to side and from top to bottom...
            expect(span(fill, 1)).toEqual(span(leaf, 1))
            // ...up to a hair from either face: deeper, a leaf's lit edge shows beside the dark line.
            for (const end of [0, 1]) {
              const deep = Math.abs(span(fill, 2)[end] - span(leaf, 2)[end])
              expect(deep).toBeGreaterThan(0)
              expect(deep).toBeLessThan(0.005)
            }
          }
          // Nothing lies over the middle one: white on white, the two leaves would look like one wide post.
          const over = of(list, 'frame').filter((part) => width > 1.2 && span(part, 0)[0] < -1e-9 && span(part, 0)[1] > 1e-9 && span(part, 1)[0] < 0)
          expect(over).toEqual([])
        }
  })

  it('is made of parts with a size at every height it can be cut to', () => {
    for (const style of ['classic', 'modern'] as const)
      for (let height = 0.02; height < 2.2; height += 0.02) for (const part of parts({ width: 1.8, height, style })) expect(part.size.every((metres) => metres > 0)).toBe(true)
  })

  it('in a curved wall it follows the wall', () => {
    const doc = docWith({ w: [0, 0, 8, 0] })
    doc.walls.w.bulge = 2
    const own = opening({ offset: 4, width: 1.8, wallId: 'w' })
    const bent = bentOpeningParts(wallLine(doc.walls.w), own, own.offset, openingSite(doc.walls.w, own), false, [], 'swings')
    expect(bent.map(({ material }) => material).sort()).toEqual(parts({ width: 1.8 }).map(({ material }) => material).sort())
    for (const { positions } of bent) for (const value of positions) expect(Number.isFinite(value)).toBe(true)
  })
})

describe('all else as a Door (rule 55)', () => {
  it.each([[0.9, 'door'], [1.6, 'doubleDoor']] as const)('what is done to the wall under one %s m wide goes, or is refused, as under a %s of wood', (width, fill) => {
    /** Each a house after it, or the reason it was refused, the door's name left out. */
    const outcome = (doc: HouseDoc, result: InsertResult): unknown => {
      if ('error' in result) return result.error.replace(/^A (glass|double )?\s?door/i, 'It')
      const after = 'doc' in result ? result.doc : doc
      const { offset, wallId, sill, height } = after.openings.o
      const wall = after.walls[wallId]
      const x = wall.a.x + ((wall.b.x - wall.a.x) * offset) / Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
      return { walls: Object.keys(after.walls).length, x: x.toFixed(4), sill, height, wrong: placeProblem(after, after.openings.o, 'o'), high: overLimitText(after, after.openings.o) }
    }
    const said = (act: () => void): InsertResult => {
      act()
      return messages().length > 0 ? { error: messages()[0] } : { doc: now() }
    }
    const acts: Record<string, (doc: HouseDoc) => InsertResult> = {}
    for (let x = 3.8; x <= 6.2; x += 0.1) {
      acts[`a wall from it at ${x.toFixed(1)}`] = (doc) => insertWalls(doc, [[at(x, 0), at(x, 4)]])
      acts[`its end moved to ${x.toFixed(1)}`] = (doc) => moveJunction(doc, 'ground', at(10, 0), at(x, 0))
    }
    for (const bulge of [-6, -4, -2, -0.5, 0.5, 2, 4, 6]) acts[`bent by ${bulge}`] = (doc) => bendWall(doc, 'w', bulge)
    for (const low of [0.5, 1, 1.5, 2, 2.05, 2.1, 2.15, 2.5]) {
      acts[`low to ${low}`] = (doc) => raiseWall(doc, 'w', { low })
      acts[`its height set to ${low}`] = () => said(() => setWallHeight('w', low))
    }
    for (const height of [2.4, 2.8, 3.5, 4]) acts[`the storey ${height} high`] = () => said(() => setLevelHeight('ground', height))
    acts['a storey on top'] = () => said(() => addLevel())
    acts['a wall on top'] = (doc) => insertWalls({ ...doc, levels: [...doc.levels, { id: 'l1', height: 3 }] }, [[at(0, 0), at(10, 0)]], 'l1')

    const reached = new Set<string>()
    for (const [name, act] of Object.entries(acts))
      for (const height of [2.1, 2.5]) {
        const [glass, wood] = [opening({ width, height }), opening({ width, height, fill, glazing: undefined })].map((o) => {
          const doc = house()
          doc.openings.o = o
          load(doc)
          return outcome(doc, act(now()))
        })
        expect([name, height, glass]).toEqual([name, height, wood])
        reached.add(typeof glass === 'string' ? 'refused' : 'goes')
      }
    expect([...reached].sort()).toEqual(['goes', 'refused'])
  })

  it('the preview has its leaves and its handles outside the wall, of two leaves on the face they hang on alone, as Double', () => {
    for (const spec of [SWING, { ...SWING, width: 1.8 }, { ...SWING, width: 1.8, style: 'modern' as const }]) {
      const list = ghostLook({ spec, flip: false, depth: undefined, wall: { thickness: 0.15, offset: 0 }, cut: false, slides: 'swings' }).parts
      const handles = list.filter(({ mesh }) => mesh)
      expect(handles.map(({ side }) => side).sort()).toEqual(spec.width > 1.2 ? [-1, -1] : [-1, 1])
      const out = Math.max(...list.filter(({ material }) => material === 'frame').map(({ position, size }) => position[2] + size[2] / 2))
      expect(out).toBeGreaterThan(0.075)
      for (const { position, side } of handles) expect(position[2] * side!).toBeGreaterThanOrEqual(out - 1e-9)
    }
    // In its own hole, by a held handle, it is drawn as it is.
    expect(ghostLook({ spec: { ...SWING, width: 1.8 }, flip: false, depth: undefined, wall: { thickness: 0.15, offset: 0 }, slides: 'swings', cut: true }).parts.length).toBeGreaterThan(5)
  })

  it('its outline shows as many swings as it has leaves, in the colour of its frame, and none where it is a window', () => {
    const frame = { kind: 'painted', color: 'forest' } as const
    const lines = (patch: Partial<Opening>) => openingOutlines({ ...opening({ frame, ...patch }) }).filter(({ open }) => open)
    expect(lines({})).toHaveLength(1)
    expect(lines({ width: 1.8 })).toHaveLength(2)
    expect(lines({})[0].fill).toBe(resolveColor('forest'))
    expect(lines({ height: 1.2 })).toHaveLength(0)
    expect(lines({ glazing: 'sliding' })).toHaveLength(0)
  })

  it('the list of hidden and locked calls it a door, and a toast a glass door', () => {
    const label = (patch: Partial<Opening>) => listFlagged(house({ hidden: true, ...patch })).map((row) => row.label)
    expect(label({})).toEqual(['Door · Ground'])
    expect(label({ height: 1.2 })).toEqual(['Window · Ground'])
    const broken = (patch: Partial<Opening>) => brokenText(house(), { opening: opening(patch), problem: 'No wall under part of it' })
    expect(broken({})).toBe('A glass door there would not stand: no wall under part of it')
    // Past its wall's own top, as on one that goes up to the roof, it is a window.
    expect(broken({ height: 3.2 })).toBe('A window there would not stand: no wall under part of it')
  })

  it('the brush calls its frame that of a door', () => {
    const label = (patch: Partial<Opening>) => partLabel(house(patch), { selection: { kind: 'opening', id: 'o' }, part: 'frame' } as Target)
    expect([label({}), label({ height: 1.2 }), label({ glazing: 'sliding' })]).toEqual(['Door · Frame', 'Window · Frame', 'Window · Frame'])
  })

  it('its one colour is its frame', () => {
    expect(openingBar.thing!.colours!(house(), 'o').map(({ label }) => label)).toEqual(['Frame'])
  })

  it('its shaders are made ahead for one leaf and two, with both frames', () => {
    // The six pictures, each as it is held and as it stands, and three more of this one.
    const looks = picturesOf('door').map(({ look }) => look)
    const [pictured, more] = [DOORS_AHEAD.filter(({ look }) => look), DOORS_AHEAD.filter(({ look }) => !look)]
    expect(pictured.map(({ look }) => look)).toEqual(looks.flatMap((look) => [look, look]))
    expect(more).toHaveLength(3)
  })

  it('what says that it swings alone is the glass, not the filling left behind', () => {
    expect(swings({ ...opening(), fill: 'none' })).toBe(false)
  })
})
