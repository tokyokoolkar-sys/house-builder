// A second finger cancels (SPEC v20 20c rule 2): a pinch adds no point and selects nothing, and a drag a second
// finger joins commits nothing. The fingers are told to the window first, as the browser does, then to the scene.
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { SelectLayer } from '../../hud/SelectLayer'
import { mount, send, unmount, type World } from '../sizes/pointerHarness'
import { DrawTool } from '../walls/DrawTool'
import { docWith } from '../walls/testDocs'
import { FloorTool } from './FloorTool'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

let stop = () => {}
const floors = () => Object.values(useHouse.getState().doc.floors)
const walls = () => Object.values(useHouse.getState().doc.walls)

/** One finger's tap at a point. */
async function tap(at: World) {
  onWindow('pointerdown', 1)
  await send('Down', at, { buttons: 1 })
  onWindow('pointerup', 1)
  await send('Up', at)
  await send('Click', at)
}

/** Two fingers pinch over a point: down, down, apart, up, up; the browser may still send the first finger's click. */
async function pinch(at: World) {
  onWindow('pointerdown', 1, 40, 50)
  await send('Down', at, { buttons: 1 })
  onWindow('pointerdown', 2, 60, 50)
  onWindow('pointermove', 1, 30, 50)
  onWindow('pointermove', 2, 70, 50)
  onWindow('pointerup', 2, 70, 50)
  onWindow('pointerup', 1, 30, 50)
  await send('Up', at)
  await send('Click', at)
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useLastPointer.setState({ kind: 'touch' })
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'floor', editing: false, selection: null, selected: [], toasts: [], objectSnap: false, pointerWorld: new THREE.Vector3() })
})
afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('a pinch while drawing a floor', () => {
  it('adds no point for either finger', async () => {
    await mount(<><GroundCatcher /><FloorTool /></>)
    await tap([0, 0, 0])
    await tap([3, 0, 0])
    await pinch([6, 0, 6])
    await tap([3, 0, 4])
    await act(async () => void emitToolKey('Enter'))
    expect(floors()).toHaveLength(1)
    expect(floors()[0].nodes.map(({ x, z }) => [x, z])).toEqual([[0, 0], [3, 0], [3, 4]])
  })
})

describe('a pinch under the select tool', () => {
  it('selects nothing and clears nothing, where a tap clears', async () => {
    useHouse.getState().load(docWith({ a: [0, 0, 4, 0] }))
    useUI.setState({ tool: 'select' })
    useUI.getState().setSelection({ kind: 'wall', id: 'a' })
    await mount(<><GroundCatcher /><SelectLayer /></>)
    await pinch([0, 0, 5])
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'a' })
    await tap([0, 0, 5])
    expect(useUI.getState().selection).toBeNull()
  })
})

describe('a wall drag a second finger joins', () => {
  it('is given up: the release places nothing', async () => {
    useUI.setState({ tool: 'wall' })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    onWindow('pointerdown', 1)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
    onWindow('pointerdown', 2)
    await send('Move', [0, 0, -4], { buttons: 1 })
    onWindow('pointerup', 2)
    onWindow('pointerup', 1)
    await send('Up', [0, 0, -4])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, pointerType: 'touch', pointerId: 1 })))
    expect(walls()).toHaveLength(0)
  })

  it('places its wall with one finger alone', async () => {
    useUI.setState({ tool: 'wall' })
    await mount(<><GroundCatcher /><DrawTool kind="wall" /></>)
    onWindow('pointerdown', 1)
    await send('Down', [0, 0, 0], { buttons: 1 })
    await send('Move', [0, 0, -3], { buttons: 1 })
    onWindow('pointerup', 1)
    await send('Up', [0, 0, -3])
    expect(walls()).toHaveLength(1)
  })
})
