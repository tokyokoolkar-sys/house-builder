// One finger and the camera (SPEC v20 20c rule 6), with the real Orbit and Plan rigs and three's OrbitControls. The
// canvas's wrapper here orders its listeners as the page does for a press on the canvas inside it: the capturing
// ones first, then the rest, each in the order they were added.
import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pickData } from '../../core/pick'
import { useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { OrbitRig } from './OrbitRig'
import { PlanRig } from './PlanRig'

extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const WIDTH = 200
const HEIGHT = 100

interface Listener {
  type: string
  fn: EventListener
  capture: boolean
}

/** The canvas's wrapper: R3F and the controls listen on it; the controls follow a held pointer on its document. */
function wrapper() {
  const listeners: Listener[] = []
  const page = new EventTarget()
  const captureOf = (options?: boolean | AddEventListenerOptions) => (typeof options === 'boolean' ? options : !!options?.capture)
  return {
    width: WIDTH,
    height: HEIGHT,
    clientWidth: WIDTH,
    clientHeight: HEIGHT,
    style: {},
    ownerDocument: page,
    listeners,
    addEventListener(type: string, fn: EventListener, options?: boolean | AddEventListenerOptions) {
      listeners.push({ type, fn, capture: captureOf(options) })
    },
    removeEventListener(type: string, fn: EventListener, options?: boolean | AddEventListenerOptions) {
      const at = listeners.findIndex((one) => one.type === type && one.fn === fn && one.capture === captureOf(options))
      if (at >= 0) listeners.splice(at, 1)
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT, x: 0, y: 0 }),
    /** A press on the canvas inside the wrapper: capturing listeners first, then the others. */
    press(event: Event) {
      const own = listeners.filter((one) => one.type === event.type)
      for (const one of [...own.filter((l) => l.capture), ...own.filter((l) => !l.capture)]) one.fn(event)
    },
  }
}

const renderer = (element: unknown) => () => ({
  domElement: element,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>
let state: () => RootState
let element: ReturnType<typeof wrapper>
let clock = 0

/** a wall-like box at the orbit centre, under the middle of the screen */
const PICKED = pickData({ selection: { kind: 'wall', id: 'w' } })
/** a handle (drawn over everything), to the right of the box */
const HANDLE_AT = new THREE.Vector3(3, 0, 0)

async function mount(rig: 'orbit' | 'plan') {
  element = wrapper()
  root = createRoot(element as unknown as HTMLCanvasElement)
  await root.configure({
    gl: renderer(element) as never,
    events,
    frameloop: 'never',
    size: { width: WIDTH, height: HEIGHT, top: 0, left: 0 },
    camera: { position: [10, 20, 20], fov: 35 },
  })
  await act(async () => {
    const store = root.render(
      <>
        {rig === 'orbit' ? <OrbitRig /> : <PlanRig />}
        <mesh userData={PICKED}>
          <boxGeometry args={[2, 2, 2]} />
          <meshBasicMaterial />
        </mesh>
        <mesh position={HANDLE_AT}>
          <sphereGeometry args={[0.6]} />
          <meshBasicMaterial depthTest={false} />
        </mesh>
      </>,
    )
    state = store.getState
  })
  await run(0.1)
}

async function run(seconds: number) {
  for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
    clock += 1 / 60
    await act(async () => state().advance(clock))
  }
}

const controls = () => state().controls as unknown as { touches: { ONE?: THREE.TOUCH; TWO?: THREE.TOUCH } }

/** A pointer event of this kind at a pixel. */
function pointer(type: string, kind: 'touch' | 'mouse', x: number, y: number, buttons: number, on: object = element) {
  const event = new Event(type)
  const fields = {
    pointerType: kind,
    pointerId: kind === 'touch' ? 7 : 1,
    isPrimary: true,
    button: type === 'pointermove' ? -1 : 0,
    buttons,
    clientX: x,
    clientY: y,
    pageX: x,
    pageY: y,
    offsetX: x,
    offsetY: y,
    target: on,
  }
  // Own fields over the event's getters (target among them), as a browser's event would carry them.
  for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value })
  return event
}

/** A press there and a drag 40 px to the right, as one finger (or the mouse's left button) would. */
async function drag(kind: 'touch' | 'mouse', x: number, y: number, on?: object) {
  useLastPointer.setState({ kind })
  state().scene.updateMatrixWorld(true)
  // The press may land on something inside the wrapper other than the canvas (a label drawn over the scene).
  await act(async () => element.press(pointer('pointerdown', kind, x, y, 1, on)))
  for (let step = 1; step <= 4; step++) await act(async () => void element.ownerDocument.dispatchEvent(pointer('pointermove', kind, x + step * 10, y, 1)))
  await act(async () => void element.ownerDocument.dispatchEvent(pointer('pointerup', kind, x + 40, y, 0)))
  await run(0.5)
}

/** Where a world point shows on the screen, in pixels. */
function screenOf(point: THREE.Vector3) {
  const ndc = point.clone().project(state().camera)
  return { x: ((ndc.x + 1) / 2) * WIDTH, y: ((1 - ndc.y) / 2) * HEIGHT }
}

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, tool: 'select', editing: false, selection: null, selected: [] })
  clock = 0
})
afterEach(async () => {
  await act(async () => root.unmount())
  useLastPointer.setState({ kind: 'mouse' })
})

describe('one finger in Orbit', () => {
  it('turns the view from empty ground with Select armed', async () => {
    await mount('orbit')
    const before = state().camera.position.clone()
    await drag('touch', 10, 10)
    expect(controls().touches.ONE).toBe(THREE.TOUCH.ROTATE)
    expect(state().camera.position.distanceTo(before)).toBeGreaterThan(0.1)
  })

  it('leaves the camera unmoved on an object', async () => {
    await mount('orbit')
    const before = state().camera.position.clone()
    await drag('touch', WIDTH / 2, HEIGHT / 2)
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })

  it('leaves the camera unmoved on a handle', async () => {
    await mount('orbit')
    const before = state().camera.position.clone()
    const at = screenOf(HANDLE_AT)
    await drag('touch', at.x, at.y)
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })

  it.each<ToolId>(['wall', 'floor', 'furniture'])('never moves the camera with the %s tool', async (tool) => {
    useUI.setState({ tool })
    await mount('orbit')
    const before = state().camera.position.clone()
    await drag('touch', 10, 10)
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })

  it('leaves one finger unset for a press on a label inside the wrapper, even over empty ground', async () => {
    await mount('orbit')
    const before = state().camera.position.clone()
    await drag('touch', 10, 10, { tagName: 'DIV' })
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })

  it('a turn from the ground leaves the next press on an object unmoved', async () => {
    await mount('orbit')
    await drag('touch', 10, 10)
    // The turn's damping glides on for a while: let it settle first (what is left of it is far below a turn's 0.1).
    await run(5)
    const before = state().camera.position.clone()
    await drag('touch', WIDTH / 2, HEIGHT / 2)
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-3)
  })

  it('never sets one finger for a mouse press, and the left button never moves the camera', async () => {
    await mount('orbit')
    const before = state().camera.position.clone()
    await drag('mouse', 10, 10)
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })

  it('keeps two fingers zooming and panning', async () => {
    await mount('orbit')
    expect(controls().touches.TWO).toBe(THREE.TOUCH.DOLLY_PAN)
  })
})

describe('one finger in Plan', () => {
  it('never moves the camera, even on empty ground', async () => {
    useUI.setState({ cameraMode: 'plan' })
    await mount('plan')
    const camera = state().camera
    const before = camera.position.clone()
    await drag('touch', 10, 10)
    expect(controls().touches.ONE).toBeUndefined()
    expect(state().camera.position.distanceTo(before)).toBeLessThan(1e-6)
  })
})
