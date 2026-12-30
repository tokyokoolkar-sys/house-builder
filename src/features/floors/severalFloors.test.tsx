// v57 (SPEC v57 rules 9, 16, 25 and 26): what the bar and the height arrow do to several drawn floors, and to one of a storey below.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, numberOf, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { addFreeEdgeRailings } from '../railings/railingEdit'
import { at, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { setSmoothBlend, setRoundness } from './blendEdit'
import { FloorArrows } from './FloorArrows'
import { ONLY_GROUND_SINKS, setFloorFinish } from './floorEdit'
import { setAllSmooth } from './smoothEdit'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

/** Two on the ground beside each other, and one upstairs, over nothing; `heights` in that order. */
function house(...heights: number[]): HouseDoc {
  const doc = docWith({})
  const ground = doc.levels[0].id
  doc.levels.push({ id: 'up', height: 3 })
  for (const [i, id] of ['a', 'b', 'c'].entries())
    doc.floors[id] = {
      id,
      levelId: id === 'c' ? 'up' : ground,
      nodes: [at(4 * i, 0), at(4 * i + 3, 0), at(4 * i + 3, 2), at(4 * i, 2)],
      finish: { ...DEFAULT_FINISH.floor('oak'), color: 'sage' },
      height: heights[i],
      sideFinish: DEFAULT_FINISH.wall(),
    }
  return doc
}

const floors = () => useHouse.getState().doc.floors
const heights = () => Object.values(floors()).map(({ height }) => height)
const steps = () => useHouse.getState().past.map(({ label }) => label)
const said = () => useUI.getState().toasts.map(({ message }) => message)

let rig: Rig | null = null
function load(doc: HouseDoc, ...ids: Id[]): void {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: false, viewing: null, activeLevelId: doc.levels[0].id, toasts: [] })
  useUI.getState().setSelected(ids.map((id) => ({ kind: 'floor', id })))
}
async function arrows(): Promise<Rig> {
  rig = await mountScene(<FloorArrows />)
  sideView(rig, [5.5, 0.5, 1])
  return rig
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the height arrow of several', () => {
  it('stands on the last, and lifts each by as much from its own height, in one step', async () => {
    load(house(0.2, 0.5, 0), 'a', 'b')
    const own = await arrows()
    expect(arrowCentre(own, 'height')![0]).toBeCloseTo(5.5, 5)
    await dragArrow(own, 'height', [[5.5, 0.9, 1], [5.5, 1.1, 1]])
    const [a, b] = heights()
    expect(b).toBeGreaterThan(0.5)
    expect(a - 0.2).toBeCloseTo(b - 0.5, 6)
    expect(steps()).toEqual(['Floor height'])
  })

  it('stops for all where the first can go no further', async () => {
    load(house(1, 0.2, 0), 'a', 'b')
    await dragArrow(await arrows(), 'height', [[5.5, 0.9, 1], [5.5, 3, 1]])
    expect(heights()).toEqual([1.2, 0.4, 0])
  })

  it('a typed height is given to each; one that cannot lie so low stays, and one message says why', async () => {
    load(house(0.2, 0.5, 0.3), 'c', 'b')
    await arrows()
    await act(async () => numberOf('height').ask(-0.4))
    expect(heights()).toEqual([0.2, -0.4, 0.3])
    expect(said()).toEqual([`1 of 2 stays as it was: ${ONLY_GROUND_SINKS}`])
    expect(steps()).toEqual(['Floor height'])
  })

  it('a typed height is kept to the centimetre, of one and of several', async () => {
    for (const ids of [['a'], ['a', 'b']]) {
      load(house(0.2, 0.5, 0.3), ...ids)
      await arrows()
      await act(async () => numberOf('height').ask(0.47))
      expect(heights().slice(0, ids.length)).toEqual(ids.map(() => 0.47))
    }
  })

  it('stays with Edit mode on, which shows no points of several; one alone has its points instead', async () => {
    load(house(0.2, 0.5, 0), 'a', 'b')
    useUI.getState().setEditing(true)
    const own = await arrows()
    expect(arrowCentre(own, 'height')).toBeDefined()
    await act(async () => useUI.getState().setSelected([{ kind: 'floor', id: 'a' }]))
    expect(arrowCentre(own, 'height')).toBeUndefined()
  })
})

it('a floor of a storey below the one in view keeps its arrow, one of a storey above has none', async () => {
  load(house(0.2, 0.5, 0), 'a')
  useUI.setState({ activeLevelId: 'up' })
  const own = await arrows()
  expect(arrowCentre(own, 'height')).toBeDefined()
  await act(async () => {
    useUI.setState({ activeLevelId: useHouse.getState().doc.levels[0].id })
    useUI.getState().setSelected([{ kind: 'floor', id: 'c' }])
  })
  expect(arrowCentre(own, 'height')).toBeUndefined()
})

describe('what the bar and More give to several, in one step', () => {
  beforeEach(() => load(house(1.2, 1.2, 0), 'a', 'b'))
  const each = <T,>(read: (floor: HouseDoc['floors'][Id]) => T) => Object.values(floors()).map(read)

  it("a picture is the top's finish in its own colour; sides, height and points stay", () => {
    const before = floors()
    setFloorFinish(['a', 'b'], 'lawn')
    expect(each(({ finish }) => finish)).toEqual([DEFAULT_FINISH.floor('lawn'), DEFAULT_FINISH.floor('lawn'), before.c.finish])
    expect(floors().a).toEqual({ ...before.a, finish: DEFAULT_FINISH.floor('lawn') })
    expect(steps()).toHaveLength(1)
  })

  it('smooth corners, the blend and its roundness', () => {
    setAllSmooth('floor', ['a', 'b'], true)
    setSmoothBlend('floor', ['a', 'b'], true)
    setRoundness('floor', ['a', 'b'], 0.8)
    const round = { smooth: [true, true, true, true], smoothBlend: true, roundness: 0.8 }
    expect([floors().a, floors().b]).toEqual([expect.objectContaining(round), expect.objectContaining(round)])
    expect(steps()).toHaveLength(3)
  })

  it('a railing round each of them', () => {
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'a' }, { kind: 'floor', id: 'b' })).toBe(true)
    expect(Object.keys(useHouse.getState().doc.railings).length).toBeGreaterThanOrEqual(2)
    expect(steps()).toHaveLength(1)
  })
})
