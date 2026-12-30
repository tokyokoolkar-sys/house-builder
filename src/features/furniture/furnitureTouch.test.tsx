// Taps without hover (SPEC v20 20c rule 7): a finger's tap places the piece where it taps, with no move before it; a
// press then drag shows the ghost under the finger and places on release. A mouse still places by its click alone.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { mount, send, unmount, type World } from '../sizes/pointerHarness'
import { useFurnitureGhost } from './furnitureGhostStore'
import { FurnitureLayer } from './FurnitureLayer'
import { pickFurniture } from './furnitureToolStore'

vi.mock('@react-three/drei', () => ({ Edges: () => null, Html: () => null, Line: () => null }))

let stop = () => {}
const pieces = () => Object.values(useHouse.getState().doc.furniture)
const ghost = () => useFurnitureGhost.getState().ghost
const near = (at: { x: number; z: number }, [x, , z]: World) => Math.hypot(at.x - x, at.z - z) < 0.6

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'furniture', activeLevelId: 'ground', selection: null, selected: [], objectSnap: false, pointerWorld: new THREE.Vector3() })
  pickFurniture('bedside-table')
  await mount(<><GroundCatcher /><FurnitureLayer /></>)
})
afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  pickFurniture(null)
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('the furniture tool under a finger', () => {
  it('places one piece at a tap, with no move before it, and shows nothing after', async () => {
    useLastPointer.setState({ kind: 'touch' })
    expect(ghost()).toBeNull()
    onWindow('pointerdown', 1)
    await send('Down', [3, 0, -2], { buttons: 1 })
    expect(ghost()).not.toBeNull()
    onWindow('pointerup', 1)
    await send('Up', [3, 0, -2])
    await send('Click', [3, 0, -2])
    expect(pieces()).toHaveLength(1)
    expect(near(pieces()[0].at, [3, 0, -2])).toBe(true)
    expect(ghost()).toBeNull()
  })

  it('follows a press then drag with the ghost and places where the finger lifts', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await send('Down', [-3, 0, 0], { buttons: 1 })
    await send('Move', [1, 0, 2], { buttons: 1 })
    expect(near(ghost()!.at, [1, 0, 2])).toBe(true)
    onWindow('pointerup', 1)
    // A drag gives no click.
    await send('Up', [2, 0, 3])
    expect(pieces()).toHaveLength(1)
    expect(near(pieces()[0].at, [2, 0, 3])).toBe(true)
    expect(ghost()).toBeNull()
  })

  it('hides the ghost when a finger lifts, even with no click to follow (nothing placed)', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await send('Down', [3, 0, -2], { buttons: 1 })
    expect(ghost()).not.toBeNull()
    onWindow('pointerup', 1)
    await send('Up', [3, 0, -2])
    expect(pieces()).toHaveLength(0)
    expect(ghost()).toBeNull()
  })

  it('places nothing for a pinch', async () => {
    useLastPointer.setState({ kind: 'touch' })
    onWindow('pointerdown', 1)
    await send('Down', [-3, 0, 0], { buttons: 1 })
    onWindow('pointerdown', 2)
    await send('Move', [1, 0, 2], { buttons: 1 })
    onWindow('pointerup', 2)
    onWindow('pointerup', 1)
    await send('Up', [2, 0, 3])
    await send('Click', [2, 0, 3])
    expect(pieces()).toHaveLength(0)
  })

  it('keeps the mouse as it was: a drag places nothing, a click places one', async () => {
    await send('Down', [-3, 0, 0], { buttons: 1 })
    await send('Move', [1, 0, 2], { buttons: 1 })
    await send('Up', [2, 0, 3])
    expect(pieces()).toHaveLength(0)
    await send('Move', [2, 0, 3])
    await send('Down', [2, 0, 3], { buttons: 1 })
    await send('Up', [2, 0, 3])
    await send('Click', [2, 0, 3])
    expect(pieces()).toHaveLength(1)
    // v57: a mouse's next one shows once it is away from the one just placed (SPEC v57 rule 8).
    expect(ghost()).toBeNull()
  })
})
