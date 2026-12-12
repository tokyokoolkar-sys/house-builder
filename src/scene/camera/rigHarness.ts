// An R3F root for the camera rigs' tests: real controls and events, with a renderer that draws nothing.
import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act, type ReactNode } from 'react'
import * as THREE from 'three'

extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

/** the screen is this many pixels wide and tall */
export const WIDTH = 200
export const HEIGHT = 100

const noop = () => {}
const element = {
  width: WIDTH,
  height: HEIGHT,
  clientWidth: WIDTH,
  clientHeight: HEIGHT,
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

export async function mountRig(content: ReactNode) {
  const root: ReconcilerRoot<HTMLCanvasElement> = createRoot(element)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: WIDTH, height: HEIGHT, top: 0, left: 0 },
    camera: { position: [10, 20, 20], fov: 35 },
  })
  let state!: () => RootState
  await act(async () => {
    const store = root.render(content)
    state = store.getState
  })
  let clock = 0
  /** 60 fps frames for this many seconds */
  const run = async (seconds: number) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      clock += 1 / 60
      await act(async () => state().advance(clock))
    }
  }
  /** A left click at this pixel, as the browser would send it. */
  const click = (x: number, y: number) => {
    const target = { setPointerCapture: noop, releasePointerCapture: noop, hasPointerCapture: () => true }
    const event = (type: string, buttons: number) =>
      ({ type, pointerId: 1, button: 0, buttons, offsetX: x, offsetY: y, target, stopPropagation: noop, preventDefault: noop }) as unknown as PointerEvent
    const handlers = state().events.handlers!
    state().scene.updateMatrixWorld(true)
    handlers.onPointerDown(event('pointerdown', 1))
    handlers.onPointerUp(event('pointerup', 0))
    handlers.onClick(event('click', 0))
  }
  return { state, run, click, unmount: () => act(async () => root.unmount()) }
}

export type RigRoot = Awaited<ReturnType<typeof mountRig>>

/** The controls the rig made default, with the parts the tests read. */
export const controlsOf = (state: RootState) =>
  state.controls as unknown as { target: THREE.Vector3; object: THREE.Camera; update: () => void; minPolarAngle: number; maxPolarAngle: number }
