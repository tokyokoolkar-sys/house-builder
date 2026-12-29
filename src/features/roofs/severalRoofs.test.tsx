// Several roofs at once (SPEC v57 rules 25 and 26): one step to undo, one message for those that cannot, handles on the last.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOF_BASE_OFFSET_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Id, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, numberOf, sideView } from '../../scene/arrowTestKit'
import { newFollower } from '../follow/pairs'
import { rect } from '../voids/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { useRoofDraft } from './roofDraft'
import { CANOPY_STYLE, setBeam, setHighSide, setRoofBeams, setRoofCeiling, setRoofStyle } from './roofSettings'
import { RoofHandles } from './RoofHandles'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const roof = (id: Id, x: number, patch: Partial<RoofShape> = {}): RoofShape => ({
  id,
  levelId: 'ground',
  nodes: rect(x, -2, x + 6, 2),
  bulges: [0, 0, 0, 0],
  style: 'gable',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: DEFAULT_FINISH.slopes(false),
  ends: DEFAULT_FINISH.ends(false),
  ...patch,
})
const EL = [
  { x: 10, z: 0 },
  { x: 16, z: 0 },
  { x: 16, z: 2 },
  { x: 13, z: 2 },
  { x: 13, z: 5 },
  { x: 10, z: 5 },
]
const el = (id: Id): RoofShape => roof(id, 0, { nodes: EL, bulges: EL.map(() => 0), overhangs: EL.map(() => 0.3), style: 'hip' })

const doc = () => useHouse.getState().doc
const own = (id: Id) => doc().roofs[id]
const history = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)

function load(...roofs: RoofShape[]): void {
  const house = emptyDoc()
  for (const one of roofs) house.roofs[one.id] = one
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, viewing: null, cutaway: 'up', activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(roofs.map(({ id }) => ({ kind: 'roof', id })))
}

describe('what the bar and More change', () => {
  it('a picture: each that can has it, and one message says of the rest', () => {
    load(roof('a', -8), el('b'))
    setRoofStyle(['a', 'b'], 'shed')
    expect([own('a').style, own('b').style]).toEqual(['shed', 'hip'])
    expect(history()).toEqual(['Change roof style'])
    expect(toasts()).toEqual(['1 of 2 stays as it was: needs 4 straight edges in a rectangle'])
  })

  it('a picture for one that covers a floor and one by itself, in one step', () => {
    load(roof('a', -8), roof('b', 0))
    const house = structuredClone(doc())
    house.floors.f = { id: 'f', levelId: 'ground', nodes: own('b').nodes, finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
    house.followers = { F: { ...newFollower('F', 'floor-roof', 'f'), style: 'gable' } as never }
    house.roofs.b.follower = 'F'
    useHouse.getState().load(house)
    setRoofStyle(['a', 'b'], 'flat')
    expect([own('a').style, own('b').style, doc().followers!.F]).toEqual(['flat', 'flat', newFollower('F', 'floor-roof', 'f')])
    expect(history()).toEqual(['Change roof style'])
    useHouse.getState().undo()
    expect([own('a').style, own('b').style]).toEqual(['gable', 'gable'])
  })

  it('no picture for the canopy along a wall, which says where its two are', () => {
    load(roof('a', -8), roof('b', 0, { style: 'flat' }))
    const house = structuredClone(doc())
    house.walls.w = { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 6, z: 0 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    house.followers = { F: newFollower('F', 'wall-roof', 'w') }
    house.roofs.b.follower = 'F'
    useHouse.getState().load(house)
    setRoofStyle(['a', 'b'], 'hip')
    expect([own('a').style, own('b').style]).toEqual(['hip', 'flat'])
    expect(toasts()).toEqual([`1 of 2 stays as it was: ${CANOPY_STYLE}`])
  })

  it('ceiling, beams and high side: only those that have one, with no word of the others', () => {
    load(roof('a', -8), roof('b', 0, { style: 'flat' }), roof('c', 10, { style: 'shed' }))
    const all = ['a', 'b', 'c']
    setRoofBeams(all, true)
    expect(all.map((id) => own(id).beams !== undefined)).toEqual([true, false, true])
    setBeam(all, 'spacing', 0.9)
    expect(all.map((id) => own(id).beams?.spacing)).toEqual([0.9, undefined, 0.9])
    setHighSide(all, 1)
    expect(all.map((id) => own(id).highEdge)).toEqual([undefined, undefined, 1])
    setRoofCeiling(all, true)
    expect(all.map((id) => own(id).ceiling)).toEqual(['flat', undefined, 'flat'])
    expect(history()).toEqual(['Add roof beams', 'Change beam spacing', 'Change roof high side', 'Make roof ceiling flat'])
    expect(toasts()).toEqual([])
  })
})

describe('the handles on the last', () => {
  let rig: Rig
  const mount = async (...roofs: RoofShape[]) => {
    load(...roofs)
    rig = await mountScene(<RoofHandles />)
    sideView(rig, [0, 3, 0])
  }
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    useRoofDraft.setState({ edit: null })
  })
  afterEach(async () => {
    await rig.unmount()
    vi.unstubAllGlobals()
  })

  it('are those of no edge: the edges of two roofs are not each other’s', async () => {
    await mount(roof('a', -10), roof('b', -3))
    const there = (name: string) => arrowCentre(rig, name) !== undefined
    expect(['above', 'top', 'pitch:a', 'pitch:b'].map(there)).toEqual([true, true, true, true])
    expect(['side:0', 'wedge:0'].map(there)).toEqual([false, false])
  })

  it('dragged, all go by as much, each from its own, in one step; the others are drawn so meanwhile', async () => {
    await mount(roof('a', -10, { style: 'flat', baseOffset: 0.3 }), roof('b', -3, { style: 'flat' }))
    let drawn: number[] = []
    const heard = useRoofDraft.subscribe(({ edit }) => {
      if (edit) drawn = [...(edit.also ?? []).map(({ roof: one }) => one.baseOffset), edit.roof.baseOffset]
    })
    await dragArrow(rig, 'above', [[0, 1, 0], [0, 0.2, 0]])
    heard()
    await act(async () => {})
    expect(drawn).toEqual([0.5, 0.2])
    expect([own('a').baseOffset, own('b').baseOffset]).toEqual([0.5, 0.2])
    expect(history()).toEqual(['Change roof above walls'])
  })

  it('stops for all where the first can go no further', async () => {
    await mount(roof('a', -10, { style: 'flat', baseOffset: ROOF_BASE_OFFSET_MAX - 0.1 }), roof('b', -3, { style: 'flat' }))
    await dragArrow(rig, 'above', [[0, 1, 0], [0, 5, 0]])
    await act(async () => {})
    expect([own('a').baseOffset, own('b').baseOffset]).toEqual([ROOF_BASE_OFFSET_MAX, 0.1])
  })

  it('a typed one is given to each that has such a value', async () => {
    await mount(roof('a', -10, { style: 'flat' }), roof('c', 20, { pitchDeg: 20 }), roof('b', -3))
    await act(async () => numberOf('pitch:a').ask(50))
    expect(['a', 'b', 'c'].map((id) => own(id).pitchDeg)).toEqual([35, 50, 50])
    expect([own('b').pitchDegB, history()]).toEqual([35, ['Change roof pitch']])
  })

  it('are none while one of them is on a storey over the one in view', async () => {
    await mount(roof('a', -10), roof('b', -3))
    expect(arrowCentre(rig, 'above')).toBeDefined()
    const house = structuredClone(doc())
    house.levels.push({ id: 'up', height: 3 })
    house.roofs.a.levelId = 'up'
    await act(async () => useHouse.setState({ doc: house }))
    expect(arrowCentre(rig, 'above')).toBeUndefined()
    await act(async () => useUI.setState({ activeLevelId: 'up' }))
    expect(arrowCentre(rig, 'above')).toBeDefined()
  })
})
