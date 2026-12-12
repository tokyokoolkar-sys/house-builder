// Leaving Walk gives back the camera mode it came from, with that mode's view as it was (review of v14 wave 1).
import { act } from 'react'
import { OrthographicCamera, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode } from '../../features/view/cameraMode'
import { CameraRig } from '../CameraRig'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, mountRig, type RigRoot } from './rigHarness'

let rig: RigRoot

beforeEach(async () => {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, cutaway: 'up' })
  resetOrbitMemory()
  rig = await mountRig(<CameraRig />)
  await rig.run(0.1)
  // The orbit view somewhere off the lot's middle.
  const controls = controlsOf(rig.state())
  controls.target.set(2, 0, 1)
  rig.state().camera.position.set(12, 14, 15)
  controls.update()
})
afterEach(async () => {
  await rig.unmount()
  useUI.setState({ cameraMode: 'orbit', viewing: null })
})

const choose = async (mode: 'orbit' | 'plan' | 'walk') => {
  await act(async () => chooseCameraMode(mode))
  await rig.run(0.1)
}

/** Pans Plan's view, as a middle drag would: the camera and its looking point together. */
function panPlan(by: Vector3) {
  const controls = controlsOf(rig.state())
  controls.target.add(by)
  rig.state().camera.position.add(by)
  controls.update()
}

describe('leaving Walk', () => {
  it('Orbit → Plan → pan → Walk → Orbit gives back the orbit view from before Plan', async () => {
    const orbitCamera = rig.state().camera
    const position = orbitCamera.position.clone()
    await choose('plan')
    panPlan(new Vector3(-5, 0, 4))
    await choose('walk')
    await choose('orbit')
    expect(useUI.getState().cameraMode).toBe('orbit')
    expect(rig.state().camera).toBe(orbitCamera)
    expect(rig.state().camera.position.distanceTo(position)).toBeLessThan(1e-6)
    expect(controlsOf(rig.state()).target.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })

  it('Plan → pan → Walk → Plan gives back Plan as it was', async () => {
    await choose('plan')
    panPlan(new Vector3(-5, 0, 4))
    const camera = rig.state().camera as OrthographicCamera
    const position = camera.position.clone()
    const target = controlsOf(rig.state()).target.clone()
    const zoom = camera.zoom
    await choose('walk')
    await choose('plan')
    const back = rig.state().camera as OrthographicCamera
    expect(back).toBeInstanceOf(OrthographicCamera)
    expect(back.position.distanceTo(position)).toBeLessThan(1e-6)
    expect(controlsOf(rig.state()).target.distanceTo(target)).toBeLessThan(1e-6)
    expect(back.zoom).toBeCloseTo(zoom, 9)
  })

  it('Plan → Walk → Esc (leave) returns to Plan, and Orbit after it is still the orbit view from before Plan', async () => {
    const position = rig.state().camera.position.clone()
    await choose('plan')
    panPlan(new Vector3(3, 0, -2))
    await choose('walk')
    await act(async () => (await import('../../features/view/view')).leaveView())
    await rig.run(0.1)
    expect(useUI.getState().cameraMode).toBe('plan')
    await choose('orbit')
    expect(rig.state().camera.position.distanceTo(position)).toBeLessThan(1e-6)
    expect(controlsOf(rig.state()).target.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })

  it('Orbit → Walk → Orbit gives back the orbit view', async () => {
    const position = rig.state().camera.position.clone()
    await choose('walk')
    await choose('orbit')
    expect(rig.state().camera.position.distanceTo(position)).toBeLessThan(1e-6)
    expect(controlsOf(rig.state()).target.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
  })
})
