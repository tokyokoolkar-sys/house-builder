// Moving a joined union by its body (SPEC v16 rule 17), through R3F's real event system, as ShapeBodyDrag does a solid.
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../../core/csg'
import { emptyDoc } from '../../../core/doc'
import { useHouse } from '../../../core/store'
import type { FreeShape, Selection } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { groundSubscribers } from '../../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../../walls/testRig'
import { useShapeDrag } from '../shapeDrag'
import { newShape } from '../shapeRules'
import { ShapesLayer } from '../ShapesLayer'
import { useJoinState } from './joinStore'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" /> }))

let rig: Rig

beforeAll(async () => {
  await loadManifold()
})

const stored = (id: string) => useHouse.getState().doc.shapes[id]
const history = () => useHouse.getState().past.map((entry) => entry.label)

/** Two 1 m boxes at x = 0 and x = 2 on the ground, joined as "j", selected together under the select tool. */
async function open({ selected = [{ kind: 'shape', id: 'a' }, { kind: 'shape', id: 'b' }] as Selection[] } = {}) {
  const doc = emptyDoc()
  const at = (id: string, x: number): FreeShape => ({ ...newShape(id, 'ground', 'box', 'solid', { x, z: 0 }), join: 'j' })
  doc.shapes.a = at('a', 0)
  doc.shapes.b = at('b', 2)
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], gridSizes: { wall: 1, shape: 0.5 } })
  useUI.getState().setSelected(selected)
  useJoinState.setState({ ready: true, failed: {} })
  rig = await mountScene(<ShapesLayer />)
}

/** A point on the union's top, clear of the middle of a box. */
const grab = (x = 0, z = 0): World => [x + 0.45, 1, z + 0.45]
const by = ([x, y, z]: World, dx: number, dz: number): World => [x + dx, y, z + dz]

/** Presses at `from`, moves through `path`, releases at the last point. */
async function drag(from: World, ...path: World[]) {
  await rig.send('Down', from, 1)
  for (const point of path) await rig.send('Move', point, 1)
  await rig.send('Up', path.at(-1) ?? from)
  window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
  await act(async () => {})
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useShapeDrag.setState({ drag: null })
  useJoinState.setState({ ready: false, failed: {} })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('dragging a joined union by its body', () => {
  it('moves every member together, on the grid, in one undo step named "Move shape"', async () => {
    await open()
    const from = grab(0)
    await drag(from, by(from, 2, 0), by(from, 2.2, 0.1))
    expect(stored('a').at).toEqual({ x: 2, z: 0 })
    expect(stored('b').at).toEqual({ x: 4, z: 0 })
    expect(history()).toEqual(['Move shape'])
    useHouse.getState().undo()
    expect(stored('a').at).toEqual({ x: 0, z: 0 })
    expect(stored('b').at).toEqual({ x: 2, z: 0 })
  })

  it('shows the members where the drag has them, and commits nothing until the release', async () => {
    await open()
    const from = grab(0)
    await rig.send('Down', from, 1)
    await rig.send('Move', by(from, 2, 0), 1)
    const group = useShapeDrag.getState().drag?.group ?? []
    expect(group.map((shape) => shape.at.x)).toEqual([2, 4])
    expect(stored('a').at).toEqual({ x: 0, z: 0 })
    expect(history()).toEqual([])
    await rig.send('Up', by(from, 2, 0))
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
  })
})
