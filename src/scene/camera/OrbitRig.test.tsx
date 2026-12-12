import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { CameraMode } from '../../core/types'
import { useUI } from '../../core/ui'
import { CameraRig } from '../CameraRig'
import { OrbitRig } from './OrbitRig'

// The real orbit rig and drei OrbitControls, with frames stepped by hand.
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const noop = () => {}
const element = {
  width: 100,
  height: 100,
  clientWidth: 100,
  clientHeight: 100,
  style: {},
  addEventListener: noop,
  removeEventListener: noop,
  ownerDocument: { addEventListener: noop, removeEventListener: noop },
} as unknown as HTMLCanvasElement

const renderer = () => ({
  domElement: element,
  render: noop,
  setSize: noop,
  setPixelRatio: noop,
  shadowMap: {},
  xr: { addEventListener: noop, removeEventListener: noop, setAnimationLoop: noop },
  renderLists: { dispose: noop },
  forceContextLoss: noop,
})

let root: ReconcilerRoot<HTMLCanvasElement>
let state: () => RootState
let clock = 0

beforeEach(async () => {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null })
  clock = 0
  root = createRoot(element)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: 100, height: 100, top: 0, left: 0 },
    camera: { position: [10, 20, 20] },
  })
  await act(async () => {
    const store = root.render(<OrbitRig />)
    state = store.getState
  })
  await run(0.1)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

/** Step 60 fps frames for this many seconds. */
async function run(seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    clock += 1 / 60
    await act(async () => state().advance(clock))
  }
}

const target = () => (state().controls as unknown as { target: THREE.Vector3 }).target

describe('the orbit rig', () => {
  it('stays where it is with no input', async () => {
    const start = state().camera.position.clone()
    await run(1)
    expect(state().camera.position.distanceTo(start)).toBeLessThan(1e-6)
    expect(target().length()).toBeLessThan(1e-6)
  })

  it('glides up with the active level, keeping its angle and distance', async () => {
    const before = state().camera.position.clone().sub(target())
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await run(3)
    expect(target().y).toBeCloseTo(3.2, 2)
    expect(state().camera.position.clone().sub(target()).distanceTo(before)).toBeLessThan(1e-6)
  })

  it('keeps the view between its polar limits', async () => {
    const controls = state().controls as unknown as { minPolarAngle: number; maxPolarAngle: number }
    expect(THREE.MathUtils.radToDeg(controls.minPolarAngle)).toBeCloseTo(10)
    expect(THREE.MathUtils.radToDeg(controls.maxPolarAngle)).toBeCloseTo(80)
  })
})

describe('the camera rig', () => {
  it.each<CameraMode>(['orbit', 'plan', 'elevation'])('has a working camera in %s', async (mode) => {
    useUI.setState({ cameraMode: mode })
    await act(async () => void root.render(<CameraRig />))
    await run(0.1)
    expect(state().controls).not.toBeNull()
  })

  // v14 track W: Walk looks through the walker's eyes, with no orbit controls (SPEC v14 rule 9).
  it('has the walker camera in walk', async () => {
    useUI.setState({ cameraMode: 'walk' })
    await act(async () => void root.render(<CameraRig />))
    await run(0.1)
    expect(state().controls).toBeNull()
    expect((state().camera as THREE.PerspectiveCamera).fov).toBe(70)
  })
})
