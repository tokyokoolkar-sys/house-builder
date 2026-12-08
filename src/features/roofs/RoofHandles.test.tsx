// The selected roof's handles: which arrows each style shows out of edit mode, the points in it, and that
// pulling an arrow changes its own value only.
import { act } from 'react'
import { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig } from '../walls/testRig'
import { rect } from '../voids/testDocs'
import { useRoofDraft } from './roofDraft'
import { RoofHandles } from './RoofHandles'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig

const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: rect(-3, -2, 3, 2),
  bulges: [0, 0, 0, 0],
  style: 'flat',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: DEFAULT_FINISH.slopes(true),
  ends: DEFAULT_FINISH.ends(true),
  ...patch,
})

async function open(shape: RoofShape, editing = false) {
  const doc = emptyDoc()
  doc.roofs.r = shape
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, selection: { kind: 'roof', id: 'r' }, activeLevelId: 'ground' })
  rig = await mountScene(<RoofHandles />)
}

const arrows = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('arrow:'))
    .map((o) => o.name.slice('arrow:'.length))
    .sort()
const pointHandles = () => rig.find((o): o is Object3D => o.name.startsWith('roof-handle:')).map((o) => o.name)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useRoofDraft.setState({ edit: null, selectedEdge: null })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the arrows of a selected roof', () => {
  it('gives a flat roof an overhang arrow per edge and a thickness arrow, and no base arrow', async () => {
    await open(roof())
    expect(arrows()).toEqual(['overhang:0', 'overhang:1', 'overhang:2', 'overhang:3', 'thickness'])
  })

  it('gives a gable an arrow per slope instead of a thickness one, and no single ridge or eave handle', async () => {
    await open(roof({ style: 'gable' }))
    expect(arrows()).toEqual(['overhang:0', 'overhang:1', 'overhang:2', 'overhang:3', 'pitch:a', 'pitch:b'])
    expect(rig.find((o): o is Object3D => o.name === 'roof-handle:ridge' || o.name === 'roof-handle:eave')).toHaveLength(0)
  })

  it('gives a cone an arrow on each of its edges and one at its apex', async () => {
    await open(roof({ style: 'cone', nodes: [{ x: -2, z: 0 }, { x: 2, z: 0 }], bulges: [2, 2], overhangs: [0.3, 0.3] }))
    expect(arrows()).toEqual(['overhang:0', 'overhang:1', 'pitch'])
  })

  it('shows no points or bend spheres out of edit mode', async () => {
    await open(roof())
    expect(pointHandles()).toEqual([])
  })
})

describe('a selected roof in edit mode', () => {
  it('shows the corner points and the bend points of a flat roof, and no arrows', async () => {
    await open(roof(), true)
    const handles = pointHandles()
    expect(handles.filter((n) => n.startsWith('roof-handle:node:'))).toHaveLength(4)
    expect(handles.filter((n) => n.startsWith('roof-handle:edge:'))).toHaveLength(4)
    expect(arrows()).toEqual([])
  })

  it('gives a gable its points but no bend spheres', async () => {
    await open(roof({ style: 'gable' }), true)
    expect(pointHandles().sort()).toEqual(['roof-handle:node:0', 'roof-handle:node:1', 'roof-handle:node:2', 'roof-handle:node:3'])
  })

  it('swaps the arrows for the points as edit mode is switched on, and back', async () => {
    await open(roof())
    await act(async () => useUI.getState().setEditing(true))
    expect([arrows().length, pointHandles().length]).toEqual([0, 8])
    await act(async () => useUI.getState().setEditing(false))
    expect([arrows().length, pointHandles().length]).toEqual([5, 0])
  })
})

describe('pulling an arrow', () => {
  // The test camera looks straight down from 20 m, so a press at an arrow's tail grabs it.
  const drag = async (from: [number, number, number], to: [number, number, number]) => {
    await rig.send('Down', from, 1)
    await rig.send('Move', to, 1)
    await rig.send('Up', to)
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
  }
  const stored = () => useHouse.getState().doc.roofs.r

  it('moves only that edge\'s eave, in one undo step, and remembers the edge for the card', async () => {
    await open(roof())
    // Edge 0 runs along z = -2; its arrow starts 0.375 m out, pointing to -z.
    // The view is small (about 3 px a metre), so pull far enough to count as a drag: the range stops it at 1 m.
    await drag([0, 3.2, -2.575], [0, 3.2, -5.575])
    expect(stored().overhangs).toEqual([1, 0.3, 0.3, 0.3])
    expect(useHouse.getState().past).toHaveLength(1)
    expect(useRoofDraft.getState().selectedEdge).toEqual({ roofId: 'r', index: 0 })
    useHouse.getState().undo()
    expect(stored().overhangs).toEqual([0.3, 0.3, 0.3, 0.3])
  })

  it('steepens one gable slope and leaves the other, in one undo step', async () => {
    await open(roof({ style: 'gable' }))
    // Slope A is the -z side here; its arrow starts halfway between the eave and the ridge and points up the slope, to +z.
    const tail = { z: -(2 + 0.075 + 0.3) / 2, y: 3.5 }
    await drag([0, tail.y, tail.z + 0.2], [0, tail.y, tail.z + 3])
    expect(stored().pitchDeg).toBeGreaterThan(35)
    expect(stored().pitchDegB).toBe(35)
    expect(useHouse.getState().past).toHaveLength(1)
  })
})
