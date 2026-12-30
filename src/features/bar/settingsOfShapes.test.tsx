// SPEC v57 rule 36 for shapes: every setting their card of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { Ray, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GLASS, GLASS_UNIT_KINDS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { patched } from '../../core/editEach'
import { useHouse } from '../../core/store'
import { tidy } from '../../core/pullEdge'
import type { FreeShape, GlassUnit, HouseDoc, ShapeMode } from '../../core/types'
import { numberOf } from '../../scene/arrowTestKit'
import { rectangularOf } from '../glass/blockChoice'
import { followWall } from '../shapes/attach'
import { laidMiddle, leanOf, placeAbout } from '../shapes/flat'
import { flatHit } from '../shapes/knife/face'
import { circleOutline } from '../shapes/knife/outline'
import { flatRoof, floor, knifed, lot, on, p, PLATE } from '../shapes/knife/testFloors'
import { pushed } from '../shapes/push'
import { newShape } from '../shapes/shapeRules'
import { useKnife } from '../shapes/knife/knifeStore'
import { shapeLookOf, shapeToPlace } from '../shapes/shapeHand'
import { ShapesLayer } from '../shapes/ShapesLayer'
import { useShapeTool } from '../shapes/shapeToolStore'
import { wallPresetShape } from '../shapes/wallSnap'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { takePart } from './barStore'
import { pickNew } from './looks'
import { SelectionBar } from './SelectionBar'
import { ShapeHead } from './ShapeHead'
import { Strip } from './Strip'
import { press } from './settingsButtons'
import { pickColour, pickFinish, pickTexture, pressTexture, swatch, textured, typeScale, withColour, withFinish, withTexture } from './settingsColours'
import { more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, LISTS, pressIn, testCards, typeIn, type Loose, type Setting } from './settingsKit'
import { markup, names, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const shape = () => doc().shapes.k

let rig: Rig | null = null

/** A number typed at a handle. */
async function ask(handle: string, value: number): Promise<void> {
  rig = await mountScene(<ShapesLayer />)
  await act(async () => numberOf(handle).ask(value))
}

const RECT = [p(1, 0.5), p(2.5, 0.5), p(2.5, 1.5), p(1, 1.5)]
const MODES: Record<string, ShapeMode> = { Solid: 'solid', Cut: 'cut' }
const NAMES: Record<string, string> = { Solid: 'Adds', Cut: 'Cuts' }

/** A plate with a flat roof on it, a slope beside it and a wall; the shape is `k`. */
function carried(make: (house: HouseDoc) => FreeShape): HouseDoc {
  const made = lot([floor('f', PLATE, { height: 0.4 })], [flatRoof('r', PLATE), flatRoof('s', PLATE.map((q) => p(q.x + 9, q.z)), { style: 'shed' })])
  made.walls = docWith({ w: [-3, 5, 3, 5] }).walls
  made.shapes.k = make(made)
  return made
}
const slope = (house: HouseDoc) => flatHit(house, 'ground', new Ray(new Vector3(9, 20, 0), new Vector3(0, -1, 0)))!.ref
const onWall = (house: HouseDoc) => wallPresetShape(house, { wallId: 'w', along: 2, y: 1, side: 'left' } as never, 'k', 'niche')!
const onFloor = (house: HouseDoc) => knifed(house, on({ kind: 'floor', id: 'f' }), RECT, { mode: 'solid', depth: 0.3 })
const circle = (house: HouseDoc) => knifed(house, on({ kind: 'floor', id: 'f' }), circleOutline(p(2, 2), 0.4), { mode: 'solid', depth: 0.3 })
const hole = (house: HouseDoc) => knifed(house, on({ kind: 'roof', id: 'r' }), circleOutline(p(2, 2), 0.6), pushed(-5, 0.2)!)
const stack = (house: HouseDoc) => knifed(house, slope(house), RECT, { mode: 'solid', depth: 1 })
const dent = (house: HouseDoc) => knifed(house, slope(house), RECT, { mode: 'cut', depth: 0.05 })

/** Another of the same house in its place, for a view that is of several. */
const instead = (make: (house: HouseDoc) => FreeShape) => () => {
  const none: Partial<FreeShape> = { attach: undefined, host: undefined, through: undefined, bend: undefined, tip: undefined, lean: undefined }
  return { ...none, ...carried(make).shapes.k }
}

/** What it is on says where it stands. */
const placed = (own: FreeShape) => followWall(doc(), own)
const free = (own: FreeShape) => patched(own, { attach: undefined, host: undefined, through: undefined })
const sideways = (own: FreeShape, x: number, z: number): FreeShape => ({ ...own, at: { x: tidy(own.at.x + x), z: tidy(own.at.z + z) } })

/** Only what adds has a colour, as before: a cut is made to first. */
const adds = () => void (shape().mode === 'cut' && press(<SelectionBar />, 'Adds'))
const solid = (own: FreeShape, finish: (own: FreeShape['finish']) => FreeShape['finish'] = (as) => as): FreeShape => ({ ...own, mode: 'solid', finish: finish(own.finish) })
const TEXTURED = { finish: textured(newShape('k', 'ground', 'box', 'solid', p(0, 0)).finish) }

const RIBS = { ...DEFAULT_GLASS, pattern: 'ribs', size: 0.03 } as const
const BLOCKS = { ...RIBS, pattern: 'blocks', size: 0.2 } as const
/** The plain one is not written down. */
const glassOf = (change: object) => (own: FreeShape): FreeShape => {
  const glass = { ...(own.glass ?? DEFAULT_GLASS), ...change }
  return patched(own, { glass: JSON.stringify(glass) === JSON.stringify(DEFAULT_GLASS) ? undefined : glass })
}
const pane = (label: string, old: Setting<FreeShape>['old'], ready?: Partial<FreeShape>): Setting<FreeShape> => ({ place: `More, ${label}`, ready, set: (option) => pressIn(more(), label, option), old })

const lean = (label: string, make: (house: HouseDoc) => FreeShape): Setting<FreeShape> => ({
  place: `More, ${label}`,
  ready: instead(make),
  set: (option) => pressIn(more(), label, option),
  old: (own, option) => {
    const to = option === 'Upright' ? 'upright' : 'square'
    // What it does by itself is not written down.
    return placed(patched(own, { lean: to === leanOf(patched(own, { lean: undefined })) ? undefined : to }))
  },
})
const letGo = (kind: string, make: (house: HouseDoc) => FreeShape): Setting<FreeShape> => ({ place: `More, On ${kind}`, ready: instead(make), set: () => press(more(), 'Detach'), old: free })

const SETTINGS: Record<string, Setting<FreeShape>> = {
  Makes: { place: 'the bar, Adds or cuts', set: (option) => press(<SelectionBar />, NAMES[option]), old: (own, option) => ({ ...own, mode: MODES[option] }) },
  Width: {
    place: 'its handle, width',
    set: () => ask(shape().kind === 'prism' ? 'wide' : 'side:x+', 1.4),
    // The side that is pulled moves and the other stays; an outline grows about its middle, as before.
    old: (own) => (own.kind === 'prism' ? wider(own, 1.4, own.size.y) : { ...sideways(own, (1.4 - own.size.x) / 2, 0), size: { ...own.size, x: 1.4 } }),
  },
  Length: { place: 'its handle, length', set: () => ask('high', 0.9), old: (own) => wider(own, own.size.x, 0.9) },
  Height: {
    place: 'its handle, height',
    set: () => ask(shape().kind === 'prism' ? 'high' : 'top', 0.9),
    old: (own) => (own.kind === 'prism' ? wider(own, own.size.x, 0.9) : { ...own, size: { ...own.size, y: 0.9 } }),
  },
  Depth: {
    place: 'its handle, depth',
    set: () => ask(shape().kind === 'prism' ? 'push' : 'side:z+', 1.4),
    old: (own) => (own.kind === 'prism' ? { ...own, size: { ...own.size, z: 1.4 } } : { ...sideways(own, 0, (1.4 - own.size.z) / 2), size: { ...own.size, z: 1.4 } }),
  },
  Diameter: {
    place: 'its handle, across',
    ready: () => (doc().shapes.k?.kind === 'prism' ? instead(circle)() : {}),
    set: () => ask(shape().kind === 'prism' ? 'across' : 'radius', 0.7),
    old: (own) => (own.kind === 'prism' ? wider(own, 0.7, 0.7) : { ...own, size: { x: 0.7, y: 0.7, z: 0.7 } }),
  },
  Lift: { place: 'its handle, lift', set: () => ask('lift', 0.5), old: (own) => ({ ...own, lift: 0.5 }) },
  'On wall': letGo('wall', onWall),
  'On floor': letGo('floor', onFloor),
  'On roof': letGo('roof', hole),
  Stands: lean('Stands', stack),
  'Goes in': lean('Goes in', dent),
  Glass: pane('Glass', (own, option) => patched(own, { open: option === 'Open' ? true : undefined })),
  Pattern: pane('Pattern', (own, option) => glassOf({ pattern: option.toLowerCase() })(own)),
  Tint: pane('Tint', (own, option) => glassOf({ tint: option.toLowerCase() })(own)),
  Frosted: { place: 'More, Frosted', set: () => typeIn(more(), 'Frosted', 0.4), old: glassOf({ roughness: 0.4 }) },
  Size: { place: 'More, Size', ready: { glass: RIBS }, set: () => typeIn(more(), 'Size', 5), old: glassOf({ size: 0.05 }) },
  Block: pane('Block', (own, option) => (option === 'Square' ? own : { ...own, glass: rectangularOf(own.glass!) }), { glass: BLOCKS }),
  Joint: {
    place: 'More, Joint',
    ready: { glass: rectangularOf(BLOCKS) },
    set: () => typeIn(more(), 'Joint', 8),
    old: (own) => ({ ...own, glass: { ...own.glass!, block: { ...own.glass!.block!, joint: 0.008 } } }),
  },
  Thickness: pane('Thickness', (own, option) => {
    const kind = GLASS_UNIT_KINDS.find((one) => one === option.toLowerCase())!
    // Double is what one in a roof is, 24 mm.
    return patched(own, { unit: kind === 'double' ? undefined : ((kind === 'custom' ? { kind, mm: 24 } : { kind }) as GlassUnit) })
  }),
  Finish: {
    place: "the bar's colour",
    set(option) {
      adds()
      pickFinish('Shape', option)
    },
    old: (own, option) => solid(own, (finish) => withFinish(finish, 'wall', option)),
  },
  Colour: {
    place: "the bar's colour",
    set(option) {
      adds()
      pickColour('Shape', option)
    },
    old: (own, option) => solid(own, (finish) => withColour(finish, option)),
  },
  Texture: {
    place: "the bar's colour, Texture",
    set(option) {
      adds()
      return pickTexture('Shape', option)
    },
    old: (own) => solid(own, withTexture),
  },
  'Hex tiling': {
    place: "the bar's colour, Texture",
    ready: TEXTURED,
    async set(option) {
      adds()
      if (option === 'On') await pressTexture('Shape', 'Off')
      await pressTexture('Shape', option)
    },
    old: (own, option) => solid(own, (finish) => textured(finish, { hex: option === 'On' })),
  },
  Scale: {
    place: "the bar's colour, Scale",
    ready: TEXTURED,
    set() {
      adds()
      typeScale('Shape', 2)
    },
    old: (own) => solid(own, (finish) => textured(finish, { scale: 2 })),
  },
}
/** An outline at another size, about its middle. */
function wider(own: FreeShape, x: number, y: number): FreeShape {
  const next = { ...own, size: { ...own.size, x, y }, outline: own.outline!.map((q) => ({ x: (q.x * x) / own.size.x, z: (q.z * y) / own.size.y })) }
  return own.host ? { ...next, ...placeAbout(next, laidMiddle(own)) } : next
}

const ofFinish = () => {
  adds()
  return swatch('Shape')
}
const LOOSE: Record<string, Loose<FreeShape>> = {
  ...FIRST_ROWS,
  'Turn 90°': {
    place: () => ofFinish().html(),
    ready: TEXTURED,
    press() {
      const before = shape().finish
      swatch('Shape').press('Turn 90°')
      expect(shape().finish).toEqual(textured(before, { turn: 1 }))
    },
  },
  Remove: {
    place: () => ofFinish().html(),
    ready: TEXTURED,
    press() {
      swatch('Shape').press('Remove')
      expect(shape().finish).toEqual(patched(TEXTURED.finish, { texture: undefined }))
    },
  },
}

const alone = (kind: 'box' | 'sphere', mode: ShapeMode = 'solid'): HouseDoc => {
  const made = emptyDoc()
  made.shapes.k = newShape('k', made.levels[0].id, kind, mode, p(0, 0))
  return made
}
/** An outline that was let go of, standing by itself. */
function drawn(): HouseDoc {
  const made = carried(onWall)
  return { ...emptyDoc(), shapes: { k: patched(made.shapes.k, { attach: undefined, mode: 'solid' }) } }
}

const HOUSES: Record<string, HouseDoc> = {
  box: alone('box'),
  sphere: alone('sphere'),
  'cut box': alone('box', 'cut'),
  'outline shape': drawn(),
  'shape on a wall, a floor or a roof': carried(onWall),
  'shape on a slope': carried(stack),
  'outline shape, a circle or a rectangle': carried(onFloor),
  'window in a roof': carried(hole),
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

const IN_THE_HAND = 'in the hand: shape'
allViewsOf('shapes', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({ houses: HOUSES, of: (house) => house.shapes.k, now: shape, settings: SETTINGS, loose: LOOSE, open: (made) => open(made, { kind: 'shape', id: 'k' }) })

describe('a shape in the hand', () => {
  beforeEach(() => {
    open(emptyDoc())
    useShapeTool.setState({ kind: 'box', mode: 'solid', preset: null, draw: 'points', used: {} })
    useKnife.setState({ outline: null })
    takePart('shape')
  })
  const list = LISTS[IN_THE_HAND] as Record<string, readonly string[]>
  const strip = () => names(markup(<Strip />))
  const pressed = () => [...markup(<ShapeHead />).matchAll(/aria-pressed="true"([^>]*)>([^<]*)</g)].map(([, rest, name]) => [name, rest.includes('disabled')])

  it.each([...list['card: Preset'], ...list['card: Shape'].filter((name) => name !== 'Knife')])('%s, a picture', (option) => {
    expect(strip()).toContain(option)
    pickNew('shape', option.toLowerCase())
    expect(shapeLookOf(useShapeTool.getState())).toBe(option.toLowerCase())
  })

  it.each([['Points', 'Knife, by corners', 'knife:corners'], ['Rectangle', 'Knife, rectangle', 'knife:rectangle'], ['Circle', 'Knife, circle', 'knife:circle']])('Knife, Draw: %s, a picture', (option, name, look) => {
    expect(list['card: Draw']).toContain(option)
    expect(strip()).toContain(name)
    pickNew('shape', look)
    expect(useShapeTool.getState()).toMatchObject({ kind: 'knife', preset: null, draw: option.toLowerCase() })
  })

  it.each(list['card: Makes'])('Makes: %s, in the head', (option) => {
    useShapeTool.setState({ mode: option === 'Cut' ? 'solid' : 'cut' })
    press(<ShapeHead />, NAMES[option])
    expect(pressed()).toEqual([[NAMES[option], false]])
    expect(shapeToPlace(doc(), 'n', 'ground', 'box', useShapeTool.getState().mode, p(0, 0)).mode).toBe(MODES[option])
  })

  it('a niche cuts and a shelf adds, whatever the two said before, and they say so again after', () => {
    pickNew('shape', 'niche')
    expect(pressed()).toEqual([['Cuts', true]])
    useShapeTool.setState({ mode: 'cut' })
    pickNew('shape', 'shelf')
    expect(pressed()).toEqual([['Adds', true]])
    pickNew('shape', 'cone')
    expect(pressed()).toEqual([['Cuts', false]])
  })

  it('the knife is asked nothing, and has buttons for what a finger has no key for while it draws', () => {
    const buttons = () => strip().filter((name) => ['Done', 'Back', 'Cancel', 'Adds', 'Cuts'].includes(name))
    const face = { on: 'room', id: 'r' } as never
    pickNew('shape', 'knife:corners')
    expect(buttons()).toEqual([])
    useKnife.setState({ outline: { face, points: [p(0, 0)], closed: false } })
    expect(buttons()).toEqual(['Done', 'Back', 'Cancel'])
    useKnife.setState({ outline: { face, points: RECT, closed: true } })
    expect(buttons()).toEqual(['Back', 'Cancel'])
    expect(markup(<Strip />)).toContain('Pull the arrow out to add, in to cut.')
    // A second click closes a rectangle, so there is no Done.
    pickNew('shape', 'knife:rectangle')
    useKnife.setState({ outline: { face, points: [p(0, 0)], closed: false } })
    expect(buttons()).toEqual(['Back', 'Cancel'])
  })
})
