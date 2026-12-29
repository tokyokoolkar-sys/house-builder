import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey, emitTypedKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { advance, click, mount, send, unmount } from '../sizes/pointerHarness'
import { useTypedSizeStore } from '../sizes/sizeStore'
import { FloorTool } from './FloorTool'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

const floors = () => Object.values(useHouse.getState().doc.floors)
const typeKey = (key: string) => act(async () => void emitTypedKey(key))
const press = (key: 'Enter' | 'Backspace') => act(async () => void emitToolKey(key))
/** Points the cursor at a spot on the lot: a move, then a frame, so the tool reads it. */
async function aim(at: [number, number, number]) {
  await send('Move', at)
  await advance()
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'floor', editing: false, selection: null, toasts: [], objectSnap: false, pointerWorld: new THREE.Vector3(0, 0, 0) })
  useTypedSizeStore.getState().clear()
})

afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('typed sizes in the floor tool', () => {
  it('places points by a typed length, at right angles, and a click on the first closes a 3-4-5 triangle', async () => {
    await mount(<><GroundCatcher /><FloorTool /></>)
    await click([0, 0, 0])
    await aim([5, 0, 0])
    await typeKey('3')
    await press('Enter')
    await aim([3, 0, 5])
    await typeKey('4')
    await press('Enter')
    expect(useTypedSizeStore.getState().text).toBe('')
    await click([0, 0, 0])
    expect(floors()).toHaveLength(1)
    const nodes = floors()[0].nodes
    expect(nodes).toHaveLength(3)
    expect(nodes[1].x).toBeCloseTo(3, 9)
    expect(nodes[1].z).toBeCloseTo(0, 9)
    expect(nodes[2].x).toBeCloseTo(3, 9)
    expect(nodes[2].z).toBeCloseTo(4, 9)
  })

  it('Enter with no typed text still closes a shape of three or more points', async () => {
    await mount(<><GroundCatcher /><FloorTool /></>)
    await click([0, 0, 0])
    await click([3, 0, 0])
    await click([3, 0, 4])
    await press('Enter')
    expect(floors()).toHaveLength(1)
    expect(floors()[0].nodes).toHaveLength(3)
  })

  it('Backspace edits the typed size first, then drops the last point', async () => {
    await mount(<><GroundCatcher /><FloorTool /></>)
    await click([0, 0, 0])
    await typeKey('3')
    await typeKey('.')
    await press('Backspace')
    expect(useTypedSizeStore.getState().text).toBe('3')
    await press('Backspace')
    expect(useTypedSizeStore.getState().text).toBe('')
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('drawing Smooth (SPEC v46 rule 16)', () => {
  it('gives every clicked point Smooth, closing on the first point as before', async () => {
    useUI.setState({ floorDrawSmooth: true })
    try {
      await mount(<><GroundCatcher /><FloorTool /></>)
      for (const at of [[0, 0, 0], [4, 0, 0], [4, 0, 3], [0, 0, 3], [0, 0, 0]] as [number, number, number][]) await click(at)
      expect(floors()).toHaveLength(1)
      expect(floors()[0].nodes).toHaveLength(4)
      expect(floors()[0].smooth).toEqual([true, true, true, true])
    } finally {
      useUI.setState({ floorDrawSmooth: false })
    }
  })

  it('draws Sharp points with nothing stored when the choice is off', async () => {
    await mount(<><GroundCatcher /><FloorTool /></>)
    for (const at of [[0, 0, 0], [4, 0, 0], [4, 0, 3], [0, 0, 0]] as [number, number, number][]) await click(at)
    expect(floors()).toHaveLength(1)
    expect(floors()[0].smooth).toBeUndefined()
  })
})
