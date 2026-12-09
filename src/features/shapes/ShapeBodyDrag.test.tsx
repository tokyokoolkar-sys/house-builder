// Moving a selected shape by its body in build mode (SPEC v10 Q11), through R3F's real event system.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FreeShape, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { useShapeDrag } from './shapeDrag'
import { newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => <group name="line" /> }))

let rig: Rig

const stored = () => useHouse.getState().doc.shapes.s
const history = () => useHouse.getState().past.map((entry) => entry.label)
const messages = () => useUI.getState().toasts.map((toast) => toast.message)

interface Setup {
  at?: { x: number; z: number }
  patch?: Partial<FreeShape>
  editing?: boolean
  selected?: Selection[]
  grid?: 0.1 | 0.25 | 0.5
}

/** A 1 m box on the ground (its top at 1 m), selected alone, under the select tool. */
async function open({ at = { x: 0, z: 0 }, patch = {}, editing = false, selected = [{ kind: 'shape', id: 's' }], grid = 0.5 }: Setup = {}) {
  const doc = emptyDoc()
  doc.shapes.s = { ...newShape('s', 'ground', 'box', 'solid', at), ...patch }
  doc.shapes.t = newShape('t', 'ground', 'box', 'solid', { x: -6, z: -6 })
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, activeLevelId: 'ground', toasts: [], gridSizes: { wall: 1, shape: grid } })
  useUI.getState().setSelected(selected)
  rig = await mountScene(<ShapesLayer />)
}

/**
 * A point on the box's top, 0.45 m off its centre both ways: clear of its arrows, which stand over the middle
 * and the sides (unsized by a frame, they are a metre long here).
 */
const grab = (x = 0, z = 0): World => [x + 0.45, 1, z + 0.45]
/** That point moved on the plane of the box's top. */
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
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('dragging a shape by its body', () => {
  // The test camera looks straight down from 20 m: about 3 px a metre, so a drag must travel past 1 m to count.
  it('slides it on its level, its centre on the point grid, in one undo step named "Move shape"', async () => {
    await open()
    const from = grab()
    await drag(from, by(from, 3, 0), by(from, 2.2, 0.1))
    expect(stored().at).toEqual({ x: 2, z: 0 })
    expect(history()).toEqual(['Move shape'])
    useHouse.getState().undo()
    expect(stored().at).toEqual({ x: 0, z: 0 })
  })

  it('keeps the grip where it was taken, and follows the points grid size', async () => {
    await open({ grid: 0.25 })
    const from = grab()
    await drag(from, by(from, 3, 0), by(from, 2.2, 0))
    // The centre stays 0.45 m from the pointer both ways: at (2.2, 0), on the quarter metre grid (2.25, 0).
    expect(stored().at).toEqual({ x: 2.25, z: 0 })
  })

  it('shows it where the drag has it, and commits nothing until the release', async () => {
    await open()
    const from = grab()
    await rig.send('Down', from, 1)
    await rig.send('Move', by(from, 3, -2), 1)
    expect(useShapeDrag.getState().drag?.shape.at).toEqual({ x: 3, z: -2 })
    expect(stored().at).toEqual({ x: 0, z: 0 })
    expect(history()).toEqual([])
  })

  it('refuses a spot off the lot: it stays where it last was, saying so once', async () => {
    await open({ at: { x: 10, z: 0 } })
    const from = grab(10)
    await drag(from, by(from, 1.5, 0), by(from, 3, 0), by(from, 4, 0))
    expect(stored().at).toEqual({ x: 11.5, z: 0 })
    expect(messages()).toEqual([OFF_LOT])
  })

  it('gives the drag up on Escape, with no commit', async () => {
    await open()
    const from = grab()
    await rig.send('Down', from, 1)
    await rig.send('Move', by(from, 3, 0), 1)
    await act(async () => void emitToolKey('Escape'))
    expect(useShapeDrag.getState().drag).toBeNull()
    await rig.send('Up', by(from, 3, 0))
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual([])
    expect(stored().at).toEqual({ x: 0, z: 0 })
  })

  it('commits nothing when the house changed under it', async () => {
    await open()
    const from = grab()
    await rig.send('Down', from, 1)
    await rig.send('Move', by(from, 3, 0), 1)
    await act(async () => useHouse.getState().commit('Edit shape', (draft) => void (draft.shapes.t.lift = 1)))
    await rig.send('Move', by(from, 2, 0), 1)
    await rig.send('Up', by(from, 2, 0))
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    await act(async () => {})
    expect(history()).toEqual(['Edit shape'])
    expect(stored().at).toEqual({ x: 0, z: 0 })
    expect(useShapeDrag.getState().drag).toBeNull()
  })

  it('commits nothing for a click', async () => {
    await open()
    await drag(grab())
    expect(history()).toEqual([])
  })
})

describe('when the body does not move', () => {
  it.each<[string, Setup]>([
    ['it is not selected', { selected: [] }],
    ['it is selected with another', { selected: [{ kind: 'shape', id: 's' }, { kind: 'shape', id: 't' }] }],
    ['it is attached to a wall (moving along it is the wall-following work)', { patch: { attach: { wallId: 'gone', offset: 1, side: 'left' } } }],
  ])('stays put when %s', async (_why, setup) => {
    await open(setup)
    const from = grab()
    await drag(from, by(from, 3, 0), by(from, 2, 0))
    expect(stored().at).toEqual({ x: 0, z: 0 })
    expect(history()).toEqual([])
  })

  it('stays put in edit mode, where the rings turn it instead', async () => {
    await open({ editing: true })
    // Close enough that the press on the box's top lands clear of the rings drawn round it.
    const camera = rig.camera()
    camera.position.set(0, 4, 0)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const from = grab()
    await drag(from, by(from, 1, 0), by(from, 0.8, 0))
    expect(stored()).toEqual(useHouse.getState().past.length === 0 ? stored() : null)
    expect(stored().at).toEqual({ x: 0, z: 0 })
    expect(history()).toEqual([])
  })
})
