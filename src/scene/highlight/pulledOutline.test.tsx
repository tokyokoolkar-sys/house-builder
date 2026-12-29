// The light line round what is selected goes with a stair and a railing that are pulled: each step builds them anew, and what they were made of
// before is out of the scene, where a line round it would stand still until the release.
import { act, type ReactNode } from 'react'
import { Scene, type Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { stubCanvas } from '../../features/finishes/canvasStub'
import { RailingHandles } from '../../features/railings/RailingHandles'
import { RailingMeshes } from '../../features/railings/RailingMeshes'
import { railingOf } from '../../features/railings/railingPlace'
import { StairArrows } from '../../features/stairs/StairArrows'
import { StairMeshes } from '../../features/stairs/StairMeshes'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { arrowCentre, sideView } from '../arrowTestKit'
import { groundSubscribers } from '../groundPointer'
import { OutlineSelection, type OutlineTarget } from './OutlineSelection'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))

let rig: Rig
let lit: Object3D[] = []
const strong: OutlineTarget = { selection: { set: (objects) => (lit = [...objects]), clear: () => (lit = []) } }

function inScene(object: Object3D): boolean {
  let top = object
  while (top.parent) top = top.parent
  return top instanceof Scene
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  stubCanvas()
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.stairs.s = { id: 's', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
  doc.railings.r = railingOf('r', GROUND_LEVEL_ID, [{ x: 0, z: 0 }, { x: 3, z: 0 }], 'bars', 0)
  return doc
}
const Stair = () => <StairArrows stairs={[useHouse((s) => s.doc.stairs.s)]} />

it.each<[string, Selection, string, ReactNode]>([
  ['stair', { kind: 'stair', id: 's' }, 'climb', [<StairMeshes key="m" />, <Stair key="a" />]],
  ['railing', { kind: 'railing', id: 'r' }, 'railing-height', [<RailingMeshes key="m" />, <RailingHandles key="a" />]],
])('a %s that is pulled wears it as it is drawn', async (_kind, selection, arrow, parts) => {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', editing: false, viewing: null, activeLevelId: GROUND_LEVEL_ID, cutaway: 'up' })
  useUI.getState().setSelection(selection)
  rig = await mountScene(
    <>
      {parts}
      <OutlineSelection strong={strong} soft={null} />
    </>,
  )
  sideView(rig, [2, 1.5, 0])
  await rig.frame()
  const before = lit
  expect(before.length).toBeGreaterThan(0)
  const [x, y, z] = arrowCentre(rig, arrow)!
  await rig.send('Down', [x, y, z], 1)
  for (const by of [2, 0.4]) await rig.send('Move', [x, y - by, z], 1)
  expect(lit.length).toBeGreaterThan(0)
  expect(lit.every(inScene)).toBe(true)
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
  expect(useHouse.getState().past).toHaveLength(1)
  expect(lit.every(inScene)).toBe(true)
})
