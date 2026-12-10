// The floor's height arrow: on every selected floor, flat ones included, dragging up to a platform.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { FloorArrows, } from './FloorArrows'
import { editFloorHeight, floorCentre } from './floorEdit'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const floor = () => useHouse.getState().doc.floors.f

async function open(height: number) {
  const doc = emptyDoc()
  doc.floors.f = {
    id: 'f',
    levelId: GROUND_LEVEL_ID,
    nodes: [
      { x: -2, z: -1 },
      { x: 2, z: -1 },
      { x: 2, z: 1 },
      { x: -2, z: 1 },
    ],
    finish: { kind: 'wood', color: '#be9060' },
    height,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  } as never
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'floor', id: 'f' }, toasts: [] })
  rig = await mountScene(<FloorArrows />)
  sideView(rig, [0, 0.5, 0])
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('FloorArrows', () => {
  it('shows the arrow on a flat floor too', async () => {
    await open(0)
    expect(arrowCentre(rig, 'height')).toBeDefined()
  })

  it('stands over the middle of the floor', () => {
    expect(floorCentre({ nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 0, z: 2 }] })).toEqual({ x: 2, z: 1 })
  })

  it('raises a flat floor into a platform, snapped, in one commit', async () => {
    await open(0)
    await dragArrow(rig, 'height', [[0, 0.8, 0], [0, 0.53, 0]])
    expect(floor().height).toBe(0.55)
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('stops at the highest platform', async () => {
    await open(0)
    await dragArrow(rig, 'height', [[0, 0.8, 0], [0, 3, 0]])
    expect(floor().height).toBe(PLATFORM_HEIGHT_MAX)
  })

  it('lowers a platform past flat: on the ground it sinks below the ground (v13 rule 16)', async () => {
    await open(0.6)
    await dragArrow(rig, 'height', [[0, -0.8, 0], [0, -1.2, 0]])
    // Before v13 this clamped at 0; a sunken floor on the ground goes down to -1.2 m.
    expect(floor().height).toBeLessThan(0)
    expect(floor().height).toBeGreaterThanOrEqual(-1.2)
  })

  it('gives a held drag up when an undo lands under it, and keeps the redo', async () => {
    await open(0)
    await act(async () => editFloorHeight('f', 0.3))
    const from = arrowCentre(rig, 'height')!
    const to: World = [from[0], from[1] + 0.8, from[2]]
    await rig.send('Down', from, 1)
    await rig.send('Move', to, 1)
    await act(async () => useHouse.getState().undo())
    await rig.send('Up', to)
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(floor().height).toBe(0)
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Floor height'])
  })
})
