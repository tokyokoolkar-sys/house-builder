// The placing layer under a finger (SPEC v20 20c rules 1, 2 and 7): a group waiting to be placed lands at a tap with
// no move before it, follows a press then drag and lands where the finger lifts, and a pinch places nothing; in edit
// mode a double-tap adds a point as a double-click does. A mouse goes on as before.
import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cancelPlacing, selectedClip, startPlacing, usePlacing } from '../core/groupActions'
import { forgetFingers, initPointerKind, setTapSurface, useLastPointer } from '../core/pointer'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { rect } from '../features/voids/testDocs'
import { docWith } from '../features/walls/testDocs'
import { PlacingLayer } from './PlacingLayer'

vi.mock('./GroupGhost', () => ({ GroupGhost: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = {
  width: SIZE,
  height: SIZE,
  style: {},
  addEventListener: () => {},
  removeEventListener: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: SIZE, height: SIZE }),
} as unknown as HTMLCanvasElement
const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>
let state: () => RootState
let stop = () => {}
const walls = () => Object.values(useHouse.getState().doc.walls)

/** Where a ground point shows on the screen. */
function pixel(x: number, z: number) {
  const ndc = new THREE.Vector3(x, 0, z).project(state().camera)
  return { x: ((ndc.x + 1) / 2) * SIZE, y: ((1 - ndc.y) / 2) * SIZE }
}

/** A pointer event on the canvas, sent to the window as the page bubbles it there. */
function send(type: string, kind: 'touch' | 'mouse', [x, z]: [number, number], id = 1) {
  const at = pixel(x, z)
  const event = new Event(type)
  const fields = { pointerType: kind, pointerId: id, isPrimary: id === 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: at.x, clientY: at.y, shiftKey: false, detail: 1, target: canvas }
  for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value })
  return act(async () => void window.dispatchEvent(event))
}
const tap = async (kind: 'touch' | 'mouse', at: [number, number]) => {
  await send('pointerdown', kind, at)
  await send('pointerup', kind, at)
  await send('click', kind, at)
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(docWith({ a: [0, 0, 2, 0] }))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    state = root.render(<PlacingLayer />).getState
  })
  state().camera.lookAt(0, 0, 0)
  state().camera.updateMatrixWorld()
})
afterEach(async () => {
  await act(async () => root.unmount())
  cancelPlacing()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

async function duplicateWall() {
  useUI.getState().setSelected([{ kind: 'wall', id: 'a' }])
  await act(async () => startPlacing({ clip: selectedClip().clip, verb: 'Duplicate', levels: {}, leftOut: 0 }))
}
/** the copy's west end */
const copyStart = () => walls().find((wall) => wall.id !== 'a')!.a

describe('placing a group with a finger', () => {
  it('lands where a finger taps, with no move before it', async () => {
    useLastPointer.setState({ kind: 'touch' })
    await duplicateWall()
    await tap('touch', [5, 5])
    expect(usePlacing.getState().placing).toBeNull()
    expect(walls()).toHaveLength(2)
    expect(copyStart()).toEqual({ x: 4, z: 5 })
  })

  it('lands where a dragged finger lifts', async () => {
    useLastPointer.setState({ kind: 'touch' })
    await duplicateWall()
    await send('pointerdown', 'touch', [-5, -5])
    await send('pointermove', 'touch', [0, 4])
    await send('pointerup', 'touch', [5, 5])
    expect(walls()).toHaveLength(2)
    expect(copyStart()).toEqual({ x: 4, z: 5 })
  })

  it('places nothing for a pinch', async () => {
    useLastPointer.setState({ kind: 'touch' })
    await duplicateWall()
    await send('pointerdown', 'touch', [-5, -5])
    await send('pointerdown', 'touch', [5, 5], 2)
    await send('pointerup', 'touch', [6, 6], 2)
    await send('pointerup', 'touch', [-6, -6])
    await send('click', 'touch', [-6, -6])
    expect(walls()).toHaveLength(1)
    expect(usePlacing.getState().placing).not.toBeNull()
  })

  it('keeps the mouse as it was: a drag places nothing, a click lands', async () => {
    await duplicateWall()
    await send('pointerdown', 'mouse', [-5, -5])
    await send('pointermove', 'mouse', [0, 4])
    await send('pointerup', 'mouse', [5, 5])
    expect(walls()).toHaveLength(1)
    await tap('mouse', [5, 5])
    expect(walls()).toHaveLength(2)
  })
})

describe('a double-tap in edit mode (rule 1)', () => {
  it("adds a point on the selected floor's edge, as a double-click does", async () => {
    const doc = docWith({})
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(-2, -2, 2, 2), height: 0, finish: { kind: 'oak', color: 'oak' } as never, sideFinish: { kind: 'plaster', color: 'chalk' } as never }
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'floor', id: 'f' })
    useUI.setState({ editing: true })
    useLastPointer.setState({ kind: 'touch' })
    await tap('touch', [0, -2])
    expect(useHouse.getState().doc.floors.f.nodes).toHaveLength(4)
    await tap('touch', [0, -2])
    expect(useHouse.getState().doc.floors.f.nodes).toHaveLength(5)
  })

  it('adds nothing for a HUD tap then a canvas tap, however soon and near', async () => {
    const stopSurface = setTapSurface(canvas)
    const doc = docWith({})
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(-2, -2, 2, 2), height: 0, finish: { kind: 'oak', color: 'oak' } as never, sideFinish: { kind: 'plaster', color: 'chalk' } as never }
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'floor', id: 'f' })
    useUI.setState({ editing: true })
    useLastPointer.setState({ kind: 'touch' })
    // A tap on a HUD button over the same spot, then one on the canvas.
    const at = pixel(0, -2)
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      const event = new Event(type)
      const fields = { pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, buttons: 0, clientX: at.x, clientY: at.y, detail: 1, target: new EventTarget() }
      for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value })
      await act(async () => void window.dispatchEvent(event))
    }
    await tap('touch', [0, -2])
    expect(useHouse.getState().doc.floors.f.nodes).toHaveLength(4)
    stopSurface()
  })

  it('adds nothing for two mouse clicks with no double-click', async () => {
    const doc = docWith({})
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: rect(-2, -2, 2, 2), height: 0, finish: { kind: 'oak', color: 'oak' } as never, sideFinish: { kind: 'plaster', color: 'chalk' } as never }
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'floor', id: 'f' })
    useUI.setState({ editing: true })
    await tap('mouse', [0, -2])
    await tap('mouse', [0, -2])
    expect(useHouse.getState().doc.floors.f.nodes).toHaveLength(4)
  })
})
