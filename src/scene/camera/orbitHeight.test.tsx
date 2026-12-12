// Review fix (v14): the orbit centre's Q/E height above the floor outlives a visit to Plan (or Elevation).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode } from '../../features/view/cameraMode'
import { CameraRig } from '../CameraRig'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, mountRig, type RigRoot } from './rigHarness'

let rig: RigRoot
let page: EventTarget

const key = (type: 'keydown' | 'keyup', name: string) => page.dispatchEvent(Object.assign(new Event(type), { key: name }))

beforeEach(async () => {
  page = new EventTarget()
  vi.stubGlobal('window', page)
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, cutaway: 'up', tool: 'select' })
  resetOrbitMemory()
  rig = await mountRig(<CameraRig />)
  await rig.run(0.1)
})
afterEach(async () => {
  await rig.unmount()
  useUI.setState({ viewing: null, cameraMode: 'orbit' })
  vi.unstubAllGlobals()
})

/** Holds E for half a second: the orbit centre rises above the floor. */
async function raise(): Promise<number> {
  key('keydown', 'e')
  await rig.run(0.5)
  key('keyup', 'e')
  await rig.run(0.1)
  const height = controlsOf(rig.state()).target.y
  expect(height).toBeGreaterThan(0.5)
  return height
}

describe('the orbit height', () => {
  it.each(['plan', 'elevation'] as const)('stays raised after a visit to %s', async (mode) => {
    const height = await raise()
    await act(async () => chooseCameraMode(mode))
    await rig.run(0.2)
    await act(async () => chooseCameraMode('orbit'))
    await rig.run(2)
    expect(controlsOf(rig.state()).target.y).toBeCloseTo(height, 3)
  })

  it("still starts again at a new level's floor", async () => {
    await raise()
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await rig.run(3)
    expect(controlsOf(rig.state()).target.y).toBeCloseTo(3.2, 2)
  })
})
