import { act } from 'react'
import { MathUtils, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { CameraRig } from '../CameraRig'
import { GroundCatcher } from '../GroundCatcher'
import { groundSubscribers } from '../groundPointer'
import { orbitWidth, PLAN_MAX_WIDTH, PLAN_MIN_WIDTH } from './framing'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, HEIGHT, mountRig, WIDTH, type RigRoot } from './rigHarness'

let rig: RigRoot

beforeEach(async () => {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, cutaway: 'up' })
  resetOrbitMemory()
  rig = await mountRig(
    <>
      <CameraRig />
      <GroundCatcher />
    </>,
  )
  await rig.run(0.1)
  // The orbit view somewhere off the lot's middle.
  const controls = controlsOf(rig.state())
  controls.target.set(2, 0, 1)
  rig.state().camera.position.set(12, 14, 15)
  controls.update()
})
afterEach(async () => {
  groundSubscribers.clear()
  await rig.unmount()
})

const plan = () => act(async () => useUI.getState().setCameraMode('plan'))
const orbit = () => act(async () => useUI.getState().setCameraMode('orbit'))
/** metres across the screen */
const shownWidth = (camera: OrthographicCamera) => (camera.right - camera.left) / camera.zoom

describe('the plan rig', () => {
  it('looks straight down with an orthographic camera, centred where the orbit camera looked', async () => {
    const orbitCamera = rig.state().camera as PerspectiveCamera
    const distance = orbitCamera.position.distanceTo(new Vector3(2, 0, 1))
    await plan()
    await rig.run(0.1)
    const camera = rig.state().camera
    expect(camera).toBeInstanceOf(OrthographicCamera)
    const forward = camera.getWorldDirection(new Vector3())
    expect(forward.y).toBeCloseTo(-1, 6)
    // -z is up the screen.
    expect(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).z).toBeCloseTo(-1, 3)
    const target = controlsOf(rig.state()).target
    expect([target.x, target.y, target.z]).toEqual([2, 0, 1])
    expect(shownWidth(camera as OrthographicCamera)).toBeCloseTo(orbitWidth(distance, 35, WIDTH / HEIGHT), 6)
  })

  it('never turns, and zooms only between 4 m and 120 m across', async () => {
    await plan()
    const controls = rig.state().controls as unknown as { enableRotate: boolean; minZoom: number; maxZoom: number; mouseButtons: object }
    expect(controls.enableRotate).toBe(false)
    expect(controls.mouseButtons).toEqual({ MIDDLE: 2 })
    expect(WIDTH / controls.maxZoom).toBeCloseTo(PLAN_MIN_WIDTH)
    expect(WIDTH / controls.minZoom).toBeCloseTo(PLAN_MAX_WIDTH)
  })

  it('follows the active level down to its floor', async () => {
    await plan()
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await rig.run(3)
    expect(controlsOf(rig.state()).target.y).toBeCloseTo(3.2, 2)
    expect(rig.state().camera.getWorldDirection(new Vector3()).y).toBeCloseTo(-1, 6)
  })

  it('puts the orbit camera back exactly on leaving', async () => {
    const orbitCamera = rig.state().camera
    const position = orbitCamera.position.clone()
    await plan()
    await rig.run(0.2)
    await orbit()
    await rig.run(0.1)
    const { camera } = rig.state()
    expect(camera).toBe(orbitCamera)
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-6)
    const controls = controlsOf(rig.state())
    expect(controls.object).toBe(orbitCamera)
    expect(controls.target.distanceTo(new Vector3(2, 0, 1))).toBeLessThan(1e-6)
    // The orbit rig's own limits are on the controls it drives.
    expect(MathUtils.radToDeg(controls.maxPolarAngle)).toBeCloseTo(80)
  })

  it('hits the ground where the pointer is', async () => {
    await plan()
    await rig.run(0.1)
    const onClick = vi.fn()
    groundSubscribers.add({ height: 0, handlers: { current: { onClick } }, point: { current: null } })
    const camera = rig.state().camera as OrthographicCamera
    // 40 px right of the middle and 20 px down: +x and +z on the plan.
    rig.click(WIDTH / 2 + 40, HEIGHT / 2 + 20)
    expect(onClick).toHaveBeenCalledOnce()
    const point = onClick.mock.calls[0][0]
    expect(point.x).toBeCloseTo(2 + 40 / camera.zoom, 6)
    expect(point.z).toBeCloseTo(1 + 20 / camera.zoom, 6)
  })
})
