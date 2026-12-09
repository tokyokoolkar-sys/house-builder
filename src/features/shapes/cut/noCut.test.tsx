// A house without a cut never fetches the cut library (SPEC v10): every layer that cuts is mounted, and
// nothing asks for it until a cut shape exists.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../../core/csg'
import { emptyDoc } from '../../../core/doc'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { groundSubscribers } from '../../../scene/groundPointer'
import { FloorsLayer } from '../../floors/FloorsLayer'
import { docWith } from '../../walls/testDocs'
import { mountScene, type Rig } from '../../walls/testRig'
import { WallsLayer } from '../../walls/WallsLayer'
import { newShape } from '../shapeRules'
import { ShapesLayer } from '../ShapesLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
vi.mock('../../../core/csg', async (original) => {
  const actual = await original<typeof import('../../../core/csg')>()
  return { ...actual, loadManifold: vi.fn(actual.loadManifold) }
})

let rig: Rig

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  vi.mocked(loadManifold).mockClear()
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: 'ground' })
  rig = await mountScene(
    <>
      <WallsLayer />
      <FloorsLayer />
      <ShapesLayer />
    </>,
  )
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the cut library', () => {
  it('is not loaded for a house of walls, floors, rooms and solid shapes', async () => {
    const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [{ x: 3, z: 3 }, { x: 5, z: 3 }, { x: 5, z: 5 }], finish: { kind: 'oak', color: '#be9060' }, height: 0.3, sideFinish: { kind: 'plaster', color: 'chalk' } }
    doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: 0, z: -2 })
    await act(async () => useHouse.getState().load(doc))
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    expect(loadManifold).not.toHaveBeenCalled()
  })

  it('is loaded by the first mesh a cut shape reaches, shapes layer or not', async () => {
    await rig.unmount()
    rig = await mountScene(<WallsLayer />)
    const doc = docWith({ w: [-3, 0, 3, 0] })
    doc.shapes.c = { ...newShape('c', 'ground', 'box', 'cut', { x: 0, z: 0 }), lift: 1 }
    await act(async () => useHouse.getState().load(doc))
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    expect(loadManifold).toHaveBeenCalled()
  })
})
