// Test helper: mounts a scene in R3F's real event system, with a renderer that draws nothing, and sends it the DOM
// pointer events a browser would, aimed at world points. The drawing and measure tool tests share it.
import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act, type ReactNode } from 'react'
import * as THREE from 'three'

extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = {
  width: SIZE,
  height: SIZE,
  style: {},
  addEventListener: () => {},
  removeEventListener: () => {},
} as unknown as HTMLCanvasElement

const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: {
    addEventListener: () => {},
    removeEventListener: () => {},
    setAnimationLoop: () => {},
  },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

type Store = ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>
let root: ReconcilerRoot<HTMLCanvasElement> | null = null
let store: Store | null = null

export type World = [x: number, y: number, z: number]

function live(): Store {
  if (!store) throw new Error('nothing is mounted')
  return store
}

/** Renders the element looking straight down at the lot: +x to the right, +z down the screen. */
export async function mount(element: ReactNode): Promise<void> {
  const next = createRoot(canvas)
  root = next
  await next.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    store = next.render(element)
  })
  live().getState().camera.lookAt(0, 0, 0)
  live().getState().camera.updateMatrixWorld()
}

export async function unmount(): Promise<void> {
  const current = root
  root = null
  store = null
  if (current) await act(async () => current.unmount())
}

/** The mounted scene, for reading what it holds. */
export const scene = (): THREE.Scene => live().getState().scene

const target = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  hasPointerCapture: () => true,
}

export interface PointerOptions {
  buttons?: number
  shiftKey?: boolean
  ctrlKey?: boolean
  /** the click count a browser gives (none unless asked for) */
  detail?: number
}

/** Sends one DOM pointer event aimed at a world point. */
export async function send(type: 'Down' | 'Move' | 'Up' | 'Click', [x, y, z]: World, options: PointerOptions = {}): Promise<void> {
  const { buttons = 0, shiftKey = false, ctrlKey = false, detail } = options
  const { camera, scene: root3, events: manager } = live().getState()
  root3.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, y, z).project(camera)
  const offsetX = ((ndc.x + 1) / 2) * SIZE
  const offsetY = ((1 - ndc.y) / 2) * SIZE
  const name =
    type === 'Click' ? 'onClick' : type === 'Down' ? 'onPointerDown' : type === 'Move' ? 'onPointerMove' : 'onPointerUp'
  const domType = type === 'Click' ? 'click' : type.toLowerCase()
  await act(async () => {
    manager.handlers![name]({
      type: domType,
      pointerId: 1,
      button: 0,
      buttons,
      shiftKey,
      ctrlKey,
      ...(detail === undefined ? {} : { detail }),
      offsetX,
      offsetY,
      clientX: offsetX,
      clientY: offsetY,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    } as unknown as PointerEvent)
  })
}

export async function click(at: World, options: PointerOptions = {}): Promise<void> {
  await send('Down', at, { ...options, buttons: 1 })
  await send('Up', at, options)
  await send('Click', at, options)
}

/** A press at one point, a move to another with the button held, and a release there. */
export async function drag(from: World, to: World, options: PointerOptions = {}): Promise<void> {
  await send('Down', from, { ...options, buttons: 1 })
  await send('Move', to, { ...options, buttons: 1 })
  await send('Up', to, options)
}

/** Runs the frame loop once, so frame-driven state (a tool's cursor) catches up with the pointer. */
export async function advance(): Promise<void> {
  await act(async () => {
    live().getState().advance(performance.now())
  })
}

/** The browser bubbles a release to the window after the canvas has handled it. */
export async function releaseOnWindow(): Promise<void> {
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
}
