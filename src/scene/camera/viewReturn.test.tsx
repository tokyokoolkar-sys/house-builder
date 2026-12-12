// v14: leaving View mode into a chosen camera mode is one mode change, so the orbit view comes back exactly and
// Plan opens under the orbit centre, whichever way View mode is left (the switch's buttons, T).
import { act } from 'react'
import { Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode, togglePlan } from '../../features/view/cameraMode'
import { CameraRig } from '../CameraRig'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, mountRig, type RigRoot } from './rigHarness'

let rig: RigRoot
beforeEach(async () => {
  const doc = emptyDoc()
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, cutaway: 'up' })
  resetOrbitMemory()
  rig = await mountRig(<CameraRig />)
  await rig.run(0.1)
  const controls = controlsOf(rig.state())
  controls.target.set(2, 0, 1)
  rig.state().camera.position.set(12, 14, 15)
  controls.update()
})

afterEach(async () => {
  await rig.unmount()
  useUI.setState({ cameraMode: 'orbit', viewing: null })
})

/** One switch, then a few frames. */
const go = async (f: () => void) => {
  await act(async () => f())
  await rig.run(0.1)
}
/** Where the controls look now. */
const target = () => controlsOf(rig.state()).target.clone()

describe('leaving View mode for a chosen camera mode', () => {
  it('Orbit, Plan, Elevation, then the Orbit button: the orbit view comes back', async () => {
    await go(() => chooseCameraMode('plan'))
    await go(() => chooseCameraMode('elevation'))
    await go(() => chooseCameraMode('orbit'))
    const t = target()
    expect(t.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })
  it('Orbit, Elevation, then the Plan button: Plan opens under the orbit centre, and Orbit comes back', async () => {
    await go(() => chooseCameraMode('elevation'))
    await go(() => chooseCameraMode('plan'))
    const p = target()
    await go(() => chooseCameraMode('orbit'))
    const t = target()
    expect([p.x, p.z]).toEqual([2, 1])
    expect(t.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })
  it('Orbit, Elevation, then T and T: the orbit view comes back', async () => {
    await go(() => chooseCameraMode('elevation'))
    await go(() => togglePlan())
    await go(() => togglePlan())
    const t = target()
    expect(t.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })
  it('Orbit, Walk, Elevation, then the Plan button and Orbit: the orbit view comes back', async () => {
    await go(() => chooseCameraMode('walk'))
    await go(() => chooseCameraMode('elevation'))
    await go(() => chooseCameraMode('plan'))
    await go(() => chooseCameraMode('orbit'))
    const t = target()
    expect(t.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })
})
