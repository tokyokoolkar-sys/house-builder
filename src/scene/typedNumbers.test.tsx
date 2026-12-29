// SPEC v57 rules 14 to 16: the number beside each handle, and what a typed one does: what a drag let go there would do, one step to undo.
import { act, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseDoc, Opening, OpeningSpec, RoofShape, Selection, Stair } from '../core/types'
import { OPENING_PRESETS } from '../core/constants'
import { DEFAULT_FINISH } from '../core/finishes'
import { emptyDoc } from '../core/doc'
import { referenceHouses } from '../dev/referenceHouses'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { ColumnArrows } from '../features/columns/ColumnArrows'
import { FloorArrows } from '../features/floors/FloorArrows'
import { FloorSideArrows } from '../features/floors/FloorSideArrows'
import { OpeningArrows } from '../features/openings/OpeningArrows'
import { ResizeHandles } from '../features/openings/ResizeHandles'
import { RailingHandles } from '../features/railings/RailingHandles'
import { RepeatLayer } from '../features/repeat/RepeatLayer'
import { RoofHandles } from '../features/roofs/RoofHandles'
import { ShapeArrows } from '../features/shapes/ShapeArrows'
import { StairArrows } from '../features/stairs/StairArrows'
import { VoidSideArrows } from '../features/voids/VoidSideArrows'
import { docWith } from '../features/walls/testDocs'
import { mountScene, type Rig } from '../features/walls/testRig'
import { wallLength } from '../features/walls'
import { JunctionHandles } from '../features/walls/JunctionHandles'
import { WallArrows } from '../features/walls/WallArrows'
import { dragArrow, numberOf, sideView } from './arrowTestKit'
import { endTypingBy, useNumbers } from './handleNumbers'
import { NumberTracker } from './NumberTracker'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))

let rig: Rig | null = null
const doc = () => useHouse.getState().doc
const commits = () => useHouse.getState().past.length
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const rect = (x0: number, z0: number, x1: number, z1: number) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]

async function open(house: HouseDoc, selection: Selection, handles: ReactNode) {
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, viewing: null, toasts: [] })
  useUI.getState().setSelection(selection)
  rig = await mountScene(<>{handles}</>)
}
const type = (name: string, size: number) => act(async () => numberOf(name).ask(size))
const says = (name: string) => numberOf(name).reads()

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  expect(useNumbers.getState().entries).toEqual([])
  vi.unstubAllGlobals()
})

// A split house: what a wall says of its place is the height of the platform it is on.
it.each([['Stands at 0.45 m', 0.45], ['Stands at 0.00 m', undefined]])('a wall says "%s"', async (said, base) => {
  const house = referenceHouses()['split-house']
  const wall = Object.values(house.walls).find((one) => one.base === base && one.levelId === house.levels[0].id)!
  await open(house, { kind: 'wall', id: wall.id }, <WallArrows />)
  expect(says('stands')).toBe(said)
})

describe('a wall', () => {
  const wall = () => doc().walls.w
  beforeEach(() => open(docWith({ w: [0, 0, 6, 0] }), { kind: 'wall', id: 'w' }, <WallArrows />))

  it('says its thickness in centimetres and its height in metres', () => {
    expect([says('thickness'), says('height')]).toEqual(['15 cm', '3.00 m'])
    expect(numberOf('thickness').props.picks).toEqual([0.1, 0.15, 0.2, 0.3])
  })

  it('takes a typed thickness and height, each one step', async () => {
    await type('thickness', 0.2)
    expect(wall().thickness).toBe(0.2)
    await type('height', 2.5)
    expect(numberOf('height').props.value()).toBe(2.5)
    expect(commits()).toBe(2)
  })

  it('what is beyond its limits goes to the nearest one it may have, as in the card', async () => {
    await type('thickness', 4)
    expect(wall().thickness).toBe(numberOf('thickness').props.rule!.max)
    await type('height', 40)
    expect(numberOf('height').props.value()).toBe(numberOf('height').props.rule!.max)
  })

  it('the size it has is no change', async () => {
    await type('height', 3)
    expect(commits()).toBe(0)
  })
})

it('a wall tied to the top of a storey says so', async () => {
  const house = docWith({ w: [0, 0, 6, 0] })
  house.levels.push({ id: 'up', height: 2.5 })
  house.walls.w.heightTo = 'up'
  await open(house, { kind: 'wall', id: 'w' }, <WallArrows />)
  expect(says('height')).toMatch(/ top, 5\.7 m$/)
})

it('a press on a handle keeps what is being typed, however far that moves it, and pulls on from there', async () => {
  await open(
    docWith({ w: [-3, 0, 3, 0] }),
    { kind: 'wall', id: 'w' },
    <>
      <WallArrows />
      <NumberTracker />
    </>,
  )
  sideView(rig!)
  await rig!.frame()
  // As the open field does at a press on the house.
  endTypingBy(() => numberOf('height').ask(1.5))
  await dragArrow(rig!, 'height', [[0, 1, 0]])
  await rig!.frame()
  expect(numberOf('height').props.value()).toBeCloseTo(2.5, 1)
  expect(commits()).toBe(2)
})

describe('a floor', () => {
  const nodes = () => doc().floors.f.nodes
  const floor = (points: { x: number; z: number }[]): HouseDoc => {
    const house = emptyDoc()
    house.floors.f = { id: 'f', levelId: 'ground', nodes: points, height: 0.4, finish: { kind: 'oak' } } as unknown as HouseDoc['floors'][string]
    return house
  }
  const handles = (
    <>
      <FloorSideArrows />
      <FloorArrows />
    </>
  )

  it('each side says how far it is across from there, and a typed one moves that side alone', async () => {
    await open(floor(rect(-2, -1, 2, 1)), { kind: 'floor', id: 'f' }, handles)
    expect([0, 1, 2, 3].map((i) => says(`side:${i}`))).toEqual(['2.00 m', '4.00 m', '2.00 m', '4.00 m'])
    expect(says('height')).toBe('0.40 m')
    await type('side:0', 3.33)
    expect(nodes()).toEqual(rect(-2, -2.33, 2, 1))
    await type('height', 0.5)
    expect(doc().floors.f.height).toBe(0.5)
    expect(commits()).toBe(2)
  })

  it('what the lot or the outline refuses changes nothing and says why', async () => {
    await open(floor(rect(-2, -1, 2, 1)), { kind: 'floor', id: 'f' }, handles)
    await type('side:0', 23.5)
    expect(nodes()).toEqual(rect(-2, -1, 2, 1))
    expect(toasts()).toHaveLength(1)
    expect(commits()).toBe(0)
  })

  it('of more than four sides each waits to be pointed at', async () => {
    const six = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 4 }, { x: 0, z: 4 }]
    await open(floor(six), { kind: 'floor', id: 'f' }, handles)
    expect(numberOf('side:0').props.quiet).toBe(true)
    expect(numberOf('height').props.quiet).toBeFalsy()
    expect(says('side:0')).toBe('4.00 m')
  })

  it('an opening in a floor has the same', async () => {
    const house = emptyDoc()
    house.voids.v = { id: 'v', levelId: 'ground', nodes: rect(-1, -1, 1, 1) } as unknown as HouseDoc['voids'][string]
    await open(house, { kind: 'void', id: 'v' }, <VoidSideArrows />)
    expect(says('side:1')).toBe('2.00 m')
    await type('side:1', 1.5)
    expect(doc().voids.v.nodes).toEqual(rect(-1, -1, 0.5, 1))
  })
})

describe('a door or window', () => {
  const glass: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 1.2, height: 1, sill: 1 }
  const opening = () => doc().openings.o as Opening
  beforeEach(async () => {
    const house = docWith({ w: [0, 0, 6, 0] })
    house.openings.o = { id: 'o', wallId: 'w', offset: 3, flip: false, frame: DEFAULT_FINISH.frame(glass.style), ...glass } as Opening
    await open(
      house,
      { kind: 'opening', id: 'o' },
      <>
        <OpeningArrows />
        <ResizeHandles />
      </>,
    )
  })

  it('says its own height, how high it stands and its width at both sides', () => {
    expect([says('head'), says('sill'), says('resize-start'), says('resize-end')]).toEqual(['1.00 m', '1.00 m', '1.20 m', '1.20 m'])
  })

  it('a typed height keeps the sill, a typed sill the height, a typed width the other side', async () => {
    await type('head', 1.4)
    expect(opening()).toMatchObject({ sill: 1, height: 1.4 })
    await type('sill', 0.4)
    expect(opening()).toMatchObject({ sill: 0.4, height: 1.4 })
    await type('resize-end', 2)
    expect(opening()).toMatchObject({ width: 2, offset: 3.4 })
    await type('resize-start', 1)
    expect(opening()).toMatchObject({ width: 1, offset: 3.9 })
    expect(commits()).toBe(4)
  })

  const reshape = (patch: Partial<Opening>) =>
    act(async () => {
      const house = structuredClone(doc())
      Object.assign(house.openings.o, patch)
      useHouse.getState().load(house)
      useUI.getState().setSelection({ kind: 'opening', id: 'o' })
    })

  it('a round one has one measure, at its head, and stays round whichever is typed', async () => {
    await reshape({ shape: 'round', width: 1, height: 1 })
    expect([numberOf('head').props.word, says('head'), numberOf('resize-end').props.quiet]).toEqual(['Diameter', '1.00 m', true])
    await type('head', 1.2)
    expect(opening()).toMatchObject({ width: 1.2, height: 1.2, sill: 1, offset: 3 })
    await type('resize-end', 0.8)
    expect(opening()).toMatchObject({ width: 0.8, height: 0.8 })
    await type('sill', 0.4)
    expect(opening()).toMatchObject({ width: 0.8, sill: 0.4 })
  })

  it('an arch says how high it rises, up to a half circle, and takes a typed one', async () => {
    await reshape({ shape: 'arch', height: 1.4 })
    expect([numberOf('rise').props.word, says('rise')]).toEqual(['Rise', '0.60 m'])
    await type('rise', 0.25)
    expect(opening()).toMatchObject({ rise: 0.25, width: 1.2, height: 1.4 })
    await type('rise', 3)
    expect(opening().rise).toBe(0.6)
    // Made narrower it is brought back into its limits.
    await type('resize-end', 0.8)
    expect(opening()).toMatchObject({ rise: 0.4, width: 0.8 })
  })

  it('a height the wall has no room for changes nothing and says why, though its arrow only goes up to the top', async () => {
    await type('head', 5)
    expect(opening().height).toBe(1)
    expect(toasts()).toEqual([expect.stringContaining('Too tall')])
  })

  describe('and several, whose numbers stand on the one selected last (rule 26)', () => {
    beforeEach(() =>
      act(async () => {
        const house = docWith({ w: [0, 0, 12, 0] })
        house.openings.o = { ...opening(), wallId: 'w', offset: 3 }
        house.openings.p = { ...opening(), id: 'p', offset: 6, width: 0.8, height: 1.5 }
        house.openings.d = { ...opening(), ...OPENING_PRESETS.door, id: 'd', offset: 9 }
        useHouse.getState().load(house)
        useUI.getState().setSelected(['d', 'p', 'o'].map((id) => ({ kind: 'opening', id })))
      }),
    )
    const all = (field: 'width' | 'height' | 'sill') => ['o', 'p', 'd'].map((id) => doc().openings[id][field])

    it('a typed one is given to each, in one step', async () => {
      expect(says('head')).toBe('1.00 m')
      await type('head', 2)
      expect(all('height')).toEqual([2, 2, 2])
      await type('resize-end', 1)
      expect(all('width')).toEqual([1, 1, 1])
      expect(commits()).toBe(2)
      expect(toasts()).toEqual([])
    })

    it('those that cannot take it stay, and one message says how many', async () => {
      await type('head', 0.5)
      expect(all('height')).toEqual([0.5, 0.5, 2.1])
      expect(toasts()).toEqual([expect.stringMatching(/^1 of 3 stays as it was: Doors are/)])
    })

    it('a door has no height above the floor: it stays on it, and that is said', async () => {
      await type('sill', 0.6)
      expect(all('sill')).toEqual([0.6, 0.6, 0])
      expect(toasts()).toEqual(['1 of 3 stays as it was: Doors stand on the floor'])
    })

    it('one that the last has already is given to the others', async () => {
      await type('resize-end', 1.2)
      expect(all('width')).toEqual([1.2, 1.2, 1.2])
      await type('head', 1)
      expect(all('height')).toEqual([1, 1, 2.1])
      expect(commits()).toBe(2)
    })

    it('where they are refused for different reasons, that of the one it stands on is given', async () => {
      await type('head', 12)
      expect(all('height')).toEqual([1, 1.5, 2.1])
      // The door, selected first, has a reason of its own.
      expect(toasts()).toEqual([expect.stringMatching(/^3 of 3 stay as they were: (?!Doors)/)])
    })
  })

  it('a width the wall has no room for changes nothing and says why', async () => {
    await type('resize-end', 9)
    expect(opening()).toMatchObject({ width: 1.2, offset: 3 })
    expect(toasts()).toHaveLength(1)
  })
})

describe('a roof', () => {
  const roof = (patch: Partial<RoofShape>): HouseDoc => {
    const house = emptyDoc()
    house.roofs.r = {
      id: 'r', levelId: 'ground', nodes: rect(-3, -2, 3, 2), bulges: [0, 0, 0, 0], overhangs: [0.3, 0.3, 0.3, 0.3], style: 'gable', pitchDeg: 30, pitchDegB: 40, baseOffset: 0, slabThickness: 0.2, ridgeAxis: 0, material: 'clay',
      ...patch,
    } as unknown as RoofShape
    return house
  }
  const stored = () => doc().roofs.r
  const show = (patch: Partial<RoofShape> = {}) => open(roof(patch), { kind: 'roof', id: 'r' }, <RoofHandles />)

  it('says every side, overhang and slope; the ridge, which moves two slopes, has none at rest', async () => {
    await show()
    expect([says('side:0'), says('side:1'), says('wedge:0'), says('top')]).toEqual(['4.00 m', '6.00 m', '0.30 m', null])
    expect([says('pitch:a'), says('pitch:b')].sort()).toEqual(['30°', '40°'])
  })

  it('takes a typed side, overhang and slope, each one step', async () => {
    await show()
    await type('side:0', 5)
    expect(stored().nodes).toEqual(rect(-3, -3, 3, 2))
    await type('wedge:1', 0.5)
    expect(stored().overhangs[1]).toBe(0.5)
    await type('pitch:b', 45)
    expect(stored().pitchDegB).toBe(45)
    expect(commits()).toBe(3)
  })

  it('a flat one takes a typed thickness', async () => {
    await show({ style: 'flat' })
    expect(says('top')).toBe('20 cm')
    await type('top', 0.3)
    expect(stored().slabThickness).toBe(0.3)
  })
})

describe('a stair', () => {
  const stair = () => doc().stairs.s
  const Selected = () => <StairArrows stairs={[useHouse((s) => s.doc.stairs.s)]} />
  const show = (patch: Partial<Stair> = {}, wallAt?: number) => {
    const house = wallAt === undefined ? emptyDoc() : docWith({ w: [-5, wallAt, 9, wallAt] })
    house.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' }, ...patch } as Stair
    return open(house, { kind: 'stair', id: 's' }, <Selected />)
  }

  it('says its width at both sides and how high it climbs; the bend has no size', async () => {
    await show()
    expect([says('left'), says('right'), says('climb'), says('bend:0')]).toEqual(['1.00 m', '1.00 m', '3.20 m', null])
  })

  it('a typed width keeps the other side; a typed height is the climb', async () => {
    await show()
    await type('right', 1.2)
    expect(stair()).toMatchObject({ width: 1.2 })
    expect(stair().at.z).toBeCloseTo(0.1)
    await type('climb', 2.6)
    expect(stair().climb).toBe(2.6)
    expect(commits()).toBe(2)
  })

  it('typed too wide for its place it stays and says so', async () => {
    await show({}, 0.65)
    await type('right', 1.5)
    expect(stair().width).toBe(1)
    expect(toasts()).toHaveLength(1)
    expect(commits()).toBe(0)
  })

  it('a landing says how many steps there are up to it, and takes another number', async () => {
    await show({ bends: [{ steps: 9, turn: 'left' }] })
    expect(says('landing:0')).toBe('9 steps')
    await type('landing:0', 11)
    expect(stair().bends).toEqual([{ steps: 11, turn: 'left' }])
    expect(says('landing:0')).toBe('11 steps')
  })
})

it('a column takes a typed height and width', async () => {
  const house = emptyDoc()
  house.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 2.5, finish: { kind: 'metal', color: 'charcoal' } } as HouseDoc['columns'][string]
  const Selected = () => <ColumnArrows columns={[useHouse((s) => s.doc.columns.c)]} />
  await open(house, { kind: 'column', id: 'c' }, <Selected />)
  expect([says('height'), says('width')]).toEqual(['2.50 m', '20 cm'])
  await type('height', 2)
  await type('width', 0.3)
  expect(doc().columns.c).toMatchObject({ height: 2, width: 0.3 })
  expect(commits()).toBe(2)
})

// v57 (rules 14 and 36): seen from the storey above, a wall and a column keep their numbers, for their sizes are nowhere else.
describe('of a storey below the one in view', () => {
  const lower = () => {
    const house = docWith({ w: [0, 0, 6, 0] })
    house.levels[0].height = 2.4
    house.levels.push({ id: 'up', height: 3 })
    house.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 3 }, section: 'square', width: 0.2, height: 2, finish: { kind: 'metal', color: 'charcoal' } } as HouseDoc['columns'][string]
    return house
  }
  /** Past what still counts as a click on this small screen, and back. */
  const PULL: [number, number, number][] = [[0, 2, 0], [0, 0.3, 0]]
  const upstairs = () => act(async () => useUI.setState({ activeLevelId: 'up', cutaway: 'down' }))
  const Column = () => <ColumnArrows columns={[useHouse((s) => s.doc.columns.c)]} />

  it.each<[string, Selection, ReactNode]>([
    ['wall', { kind: 'wall', id: 'w' }, <WallArrows key="w" />],
    ['column', { kind: 'column', id: 'c' }, <Column key="c" />],
  ])('a %s has the same sizes, limits and places as from its own', async (_kind, selection, handles) => {
    await open(lower(), selection, handles)
    await act(async () => useUI.setState({ activeLevelId: 'ground', cutaway: 'up' }))
    const all = () => useNumbers.getState().entries.map((entry) => {
        const { x, y, z } = entry.props.at()!
        return [entry.props.name, entry.reads(), entry.props.rule, x, y, z]
      })
    const own = all()
    expect(own.length).toBeGreaterThan(2)
    // Only the storey in view is cut down.
    await upstairs()
    expect(all()).toEqual(own)
  })

  it('a wall takes a typed height and a pulled one', async () => {
    await open(lower(), { kind: 'wall', id: 'w' }, <WallArrows />)
    await upstairs()
    await type('height', 2)
    expect(numberOf('height').props.value()).toBe(2)
    sideView(rig!)
    await rig!.frame()
    await dragArrow(rig!, 'height', PULL)
    await rig!.frame()
    expect(numberOf('height').props.value()).toBeCloseTo(2.3, 1)
    expect(commits()).toBe(2)
  })

  it('a column takes a typed width and a pulled height', async () => {
    await open(lower(), { kind: 'column', id: 'c' }, <Column />)
    await upstairs()
    await type('width', 0.3)
    sideView(rig!, [0, 1.5, 3])
    await rig!.frame()
    await dragArrow(rig!, 'height', PULL)
    expect(doc().columns.c.width).toBe(0.3)
    expect(doc().columns.c.height).toBeCloseTo(2.3, 1)
  })

  it('what stands on a storey above the one in view is not drawn and has none', async () => {
    const house = lower()
    house.walls.w.levelId = 'up'
    await open(house, { kind: 'wall', id: 'w' }, <WallArrows />)
    await act(async () => useUI.setState({ activeLevelId: 'ground' }))
    expect(useNumbers.getState().entries).toEqual([])
  })
})

it('a wall takes its sizes typed in Edit mode too (v57 rule 14)', async () => {
  await open(
    docWith({ w: [0, 0, 6, 0] }),
    { kind: 'wall', id: 'w' },
    <>
      <WallArrows />
      <JunctionHandles />
    </>,
  )
  await act(async () => useUI.getState().setEditing(true))
  await type('height', 2.5)
  await type('thickness', 0.2)
  // The point at its end is the one that has its length.
  await type('end:b', 5)
  expect(wallLength(doc().walls.w)).toBeCloseTo(5)
  expect([doc().walls.w.thickness, says('height'), commits()]).toEqual([0.2, '2.50 m', 3])
})

it('a railing takes a typed height; its dots have no size but are there for the others to keep clear of', async () => {
  const house = emptyDoc()
  house.railings.r = { id: 'r', levelId: 'ground', kind: 'bars', nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }], height: 1, finish: { kind: 'metal', color: 'charcoal' } } as unknown as HouseDoc['railings'][string]
  await open(house, { kind: 'railing', id: 'r' }, <RailingHandles />)
  expect(says('railing-height')).toBe('1.00 m')
  expect([says('railing-node:0'), says('railing-run:0')]).toEqual([null, null])
  expect(numberOf('railing-node:0').props.at()).not.toBeNull()
  await type('railing-height', 1.1)
  expect(doc().railings.r.height).toBe(1.1)
})

it('a box takes a typed size at every side', async () => {
  const house = emptyDoc()
  house.shapes.b = { id: 'b', levelId: 'ground', kind: 'box', mode: 'solid', at: { x: 0, z: 0 }, lift: 0, size: { x: 1, y: 2, z: 3 }, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish: { kind: 'painted', color: 'chalk' } } as unknown as HouseDoc['shapes'][string]
  const Selected = () => <ShapeArrows shape={useHouse((s) => s.doc.shapes.b)} others={[]} />
  await open(house, { kind: 'shape', id: 'b' }, <Selected />)
  expect([says('side:x+'), says('top'), says('side:z-')]).toEqual(['1.00 m', '2.00 m', '3.00 m'])
  await type('side:x+', 1.5)
  expect(doc().shapes.b.size.x).toBe(1.5)
  expect(commits()).toBe(1)
})

it('a repeat says how many there are, and takes a typed number', async () => {
  const house = emptyDoc()
  house.columns.c = { id: 'c', levelId: 'ground', at: { x: -4, z: 0 }, section: 'square', width: 0.2, height: 2.5, finish: { kind: 'metal', color: 'charcoal' } } as HouseDoc['columns'][string]
  house.repeats.p = { id: 'p', members: [{ kind: 'column', id: 'c' }], count: 3, along: { x: 1, y: 0, z: 0 } } as unknown as HouseDoc['repeats'][string]
  await open(house, { kind: 'repeat', id: 'p' }, <RepeatLayer />)
  expect(says('repeat-count')).toBe('3 in all')
  await type('repeat-count', 5)
  expect(doc().repeats.p.count).toBe(5)
})
