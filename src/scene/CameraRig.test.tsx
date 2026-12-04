import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../core/ui'
import { CameraRig } from './CameraRig'

// The real CameraRig and drei OrbitControls, with frames stepped by hand.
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
  useUI.setState({ topDown: false })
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
    const store = root.render(<CameraRig key="first" />)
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

async function pressT() {
  await act(async () => useUI.getState().toggleTopDown())
}

const polarDegrees = () => {
  const position = state().camera.position
  return THREE.MathUtils.radToDeg(Math.acos(position.y / position.length()))
}

describe('top-down toggle', () => {
  it('goes down, back, down and back to the same view', async () => {
    const start = state().camera.position.clone()
    for (let round = 0; round < 2; round++) {
      await pressT()
      await run(1)
      expect(polarDegrees()).toBeLessThan(0.1)
      await pressT()
      await run(1)
      expect(state().camera.position.distanceTo(start)).toBeLessThan(0.01)
    }
  })

  it('returns to the saved view when T is pressed again mid-transition', async () => {
    const start = state().camera.position.clone()
    await pressT()
    await run(0.2)
    await pressT()
    await run(0.2)
    await pressT()
    await run(0.2)
    await pressT()
    await run(1)
    expect(state().camera.position.distanceTo(start)).toBeLessThan(0.01)
  })

  it('still leaves top-down after the rig is remounted while looking down', async () => {
    await pressT()
    await run(1)
    await act(async () => void root.render(<CameraRig key="second" />))
    await run(0.1)
    await pressT()
    await run(1)
    await pressT()
    await run(1)
    await pressT()
    await run(1)
    expect(polarDegrees()).toBeGreaterThan(30)
  })

  it('returns when T lands in the same instant the way down finishes', async () => {
    const start = state().camera.position.clone()
    await pressT()
    await run(0.5)
    // The key arrives, and a frame runs before React has re-run any effect.
    await act(async () => {
      useUI.getState().toggleTopDown()
      for (let i = 0; i < 6; i++) state().advance((clock += 1 / 60))
    })
    await run(1)
    expect(state().camera.position.distanceTo(start)).toBeLessThan(0.01)
  })

  it.each([
    ['on the way back up', 1, 0.2],
    ['early on the way down', 0, 0.45],
  ])('turns around without a jump when T is pressed %s', async (_name, secondsAtTop, secondsMoving) => {
    if (secondsAtTop) {
      await pressT()
      await run(secondsAtTop)
    }
    await pressT()
    await run(secondsMoving)
    const before = polarDegrees()
    await pressT()
    await run(1 / 60)
    expect(Math.abs(polarDegrees() - before)).toBeLessThan(5)
  })
})
