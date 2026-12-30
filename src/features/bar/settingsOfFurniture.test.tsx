// SPEC v57 rule 36 for furniture and plants: every setting their card of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Furniture, FurnitureKind, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { TurnButton } from '../../hud/DraftButtons'
import { numberOf } from '../../scene/arrowTestKit'
import { GroupLayer } from '../../scene/GroupLayer'
import { FurnitureArrows } from '../furniture/FurnitureArrows'
import { pieceToPlace } from '../furniture/furnitureHand'
import { defaultFurnitureFinish, FURNITURE_KINDS, newFurniture } from '../furniture/furnitureKinds'
import { pulledPiece, type PulledSide } from '../furniture/furnitureSizing'
import { useFurnitureTool } from '../furniture/furnitureToolStore'
import { firstShape, plantForm, plantShapes, SHAPE_LABELS } from '../furniture/plantShapes'
import { shapedPlant } from '../furniture/furnitureEdit'
import { mountScene, type Rig } from '../walls/testRig'
import { takePart, useBar } from './barStore'
import { barThing } from './barThing'
import { pickChange, pickNew, thingLook, thingPictures } from './looks'
import { FURNITURE_PICTURES, GARDEN_PICTURES } from './partPictures'
import { press } from './settingsButtons'
import { pickColour, pickFinish, pickTexture, withColour, withFinish, withTexture } from './settingsColours'
import { more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, groupOf, LISTS, testCards, type Setting } from './settingsKit'
import { Strip } from './Strip'
import { markup, names, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const piece = () => doc().furniture.f

let rig: Rig | null = null
async function typeAt(handle: string, value: number): Promise<void> {
  rig = await mountScene(
    <>
      <FurnitureArrows />
      <GroupLayer />
    </>,
  )
  await act(async () => numberOf(handle).ask(value))
}
/** The side it is typed at moves and the one across stays, as with a pull; the card's went to both sides (SPEC v57 rule 16). */
const size = (side: PulledSide): Setting<Furniture> => ({
  place: `its handle, furniture-${side}`,
  set: () => typeAt(`furniture-${side}`, 0.6),
  old: (own) => pulledPiece(own, side, 0.6),
})
/** One that has none of its own has the one of its kind. */
const worn = (own: Furniture) => own.finish ?? defaultFurnitureFinish(own.kind)

const SETTINGS: Record<string, Setting<Furniture>> = {
  Width: size('right'),
  Depth: size('front'),
  Height: size('height'),
  Rotation: { place: 'the ring', set: () => typeAt('ring', 35), old: (own) => ({ ...own, rotationDeg: 35 }) },
  Finish: { place: "the bar's colour, Finish", set: (option) => pickFinish('Furniture', option), old: (own, option) => ({ ...own, finish: withFinish(worn(own), 'trim', option) }) },
  Colour: { place: "the bar's colour", set: (option) => pickColour('Furniture', option), old: (own, option) => ({ ...own, finish: withColour(worn(own), option) }) },
  Texture: { place: "the bar's colour, Texture", set: (option) => pickTexture('Furniture', option), old: (own) => ({ ...own, finish: withTexture(worn(own)) }) },
  Shape: {
    place: 'its pictures; More, Grow another',
    set: (option) => (option === 'New shape' ? press(more(), 'Grow another') : pickChange(barThing()!, thingPictures(doc(), barThing()!).find(({ name }) => name === option)!.look)),
    old: (own, option) => (option === 'New shape' ? { ...own, seed: SEED } : shapedPlant(own, plantShapes(own.kind).find((shape) => SHAPE_LABELS[shape] === option))),
  },
}
const SEED = 77

const withPiece = (kind: FurnitureKind, change: Partial<Furniture> = {}): HouseDoc => {
  const house = emptyDoc()
  house.furniture.f = { ...newFurniture(kind, { x: 1, z: 1 }, house.levels[0].id, 0, 'f'), ...change }
  return house
}
const HOUSES: Record<string, HouseDoc> = { furniture: withPiece('desk'), plant: withPiece('tree'), 'ceiling light': withPiece('pendant') }
const IN_THE_HAND = 'in the hand: furniture'

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => ((array as Uint32Array).fill(SEED), array))
  useFurnitureTool.setState({ picked: null, piece: 'bed-single', shapes: {}, used: {} })
})
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

allViewsOf('furniture', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({ houses: HOUSES, of: (house) => house.furniture.f, now: piece, open: (house) => open(house, { kind: 'furniture', id: 'f' }), settings: SETTINGS, loose: FIRST_ROWS })

describe('in the hand', () => {
  beforeEach(() => open(emptyDoc()))
  const lines = Object.entries(LISTS[IN_THE_HAND]).flatMap(([key, options]) => options.map((option): [string, string] => [groupOf(key), option]))
  const kindOf = (label: string) => (Object.keys(FURNITURE_KINDS) as FurnitureKind[]).find((kind) => FURNITURE_KINDS[kind].label === label)!

  it.each(lines)('%s: %s', (group, option) => {
    if (group === 'card') {
      takePart('furniture')
      return expect(names(markup(<Strip />))).toContain(option)
    }
    // Plants are Garden's, each in each of its shapes.
    if (group === 'Outdoor' || group === 'Shape') {
      takePart('garden')
      const said = names(markup(<Strip />))
      return expect(said.some((name) => (group === 'Shape' ? name.endsWith(`, ${option.toLowerCase()}`) : name === option || name.startsWith(`${option}, `)))).toBe(true)
    }
    takePart('furniture')
    expect(names(markup(<Strip />))).toEqual(expect.arrayContaining([group, option]))
    pickNew('furniture', kindOf(option))
    expect(pieceToPlace(doc(), useFurnitureTool.getState().picked!, { x: 0, z: 0 }, 'ground', 0, 'n').kind).toBe(kindOf(option))
    expect([useUI.getState().tool, useBar.getState().part]).toEqual(['furniture', 'furniture'])
  })

  it('has no plant', () => {
    takePart('furniture')
    const said = names(markup(<Strip />))
    for (const plant of LISTS[IN_THE_HAND]['card: Outdoor']) expect(said.filter((name) => name.startsWith(plant))).toEqual([])
    expect(FURNITURE_PICTURES).toHaveLength(lines.filter(([group]) => !['card', 'Outdoor', 'Shape'].includes(group)).length)
  })

  it('takes the piece again after a plant of Garden, and Garden its plant', () => {
    pickNew('furniture', 'desk')
    pickNew('garden', 'plant:tree:palm')
    expect([useBar.getState().part, useFurnitureTool.getState().picked]).toEqual(['garden', 'tree'])
    takePart('furniture')
    expect([useBar.getState().part, useFurnitureTool.getState().picked]).toEqual(['furniture', 'desk'])
    takePart('garden')
    expect([useBar.getState().part, useFurnitureTool.getState().picked, useFurnitureTool.getState().shapes.tree]).toEqual(['garden', 'tree', 'palm'])
  })
})

/** Whatever a file says it is: only one that has shapes has a picture, and that is always one of those its strip has. */
it('says of every piece which picture it has', () => {
  const kinds = [...Object.keys(FURNITURE_KINDS), 'throne'] as FurnitureKind[]
  for (const kind of kinds)
    for (const shape of [undefined, 'broad', 'grass', 'oak'] as (Furniture['shape'] | undefined)[]) {
      open(withPiece('desk', { kind, ...(shape ? { shape } : {}) }), { kind: 'furniture', id: 'f' })
      const { value } = thingLook(doc(), barThing()!)
      const looks = thingPictures(doc(), barThing()!).map(({ look }) => look)
      expect(looks).toEqual(plantShapes(kind))
      expect(value).toBe(looks.length > 0 ? plantForm(piece()) : null)
      if (value) expect(looks).toContain(value)
    }
  expect(firstShape('tree')).toBe('broad')
  expect(GARDEN_PICTURES.filter(({ look }) => look.startsWith('plant:tree:'))).toHaveLength(plantShapes('tree').length)
})

it('a finger turns the piece in the hand by the button', () => {
  expect(markup(<TurnButton />)).toContain('Turn')
})
