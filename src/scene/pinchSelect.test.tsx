// A pinch selects nothing (SPEC v20 20c rule 2), for every object at once: the canvas wrapper's one capturing click
// listener stops a finger's click that ends a touch a second finger joined, before R3F hears it. A plain finger tap
// still selects, and a mouse click is never stopped. The wrapper here orders its listeners as the page does for a
// press on the canvas inside it (the capturing ones first) and honours stopImmediatePropagation.
import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WALL_HEIGHT } from '../core/constants'
import { onWindow } from '../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../core/pointer'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { docWith } from '../features/walls/testDocs'
import { WallsLayer } from '../features/walls/WallsLayer'
import { TouchGuard } from './TouchGuard'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100

interface Listener {
  type: string
  fn: EventListener
  capture: boolean
}

/** The canvas and its wrapper in one: R3F and the guard both listen on it. */
function wrapper() {
  const listeners: Listener[] = []
  const captureOf = (options?: boolean | AddEventListenerOptions) => (typeof options === 'boolean' ? options : !!options?.capture)
  return {
    width: SIZE,
    height: SIZE,
    clientWidth: SIZE,
    clientHeight: SIZE,
    style: {},
    ownerDocument: new EventTarget(),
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
    getBoundingClientRect: () => ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE, x: 0, y: 0 }),
    /** An event on the canvas: capturing listeners first, then the others, until one stops it at once. */
    press(event: Event) {
      let stopped = false
      const stop = event.stopImmediatePropagation.bind(event)
      Object.defineProperty(event, 'stopImmediatePropagation', { value: () => ((stopped = true), stop()) })
      const own = listeners.filter((one) => one.type === event.type)
      for (const one of [...own.filter((l) => l.capture), ...own.filter((l) => !l.capture)]) {
        if (stopped) break
        one.fn(event)
      }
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
let stop = () => {}

/** Where the top of the wall's middle shows on the screen. */
function wallPixel() {
  const ndc = new THREE.Vector3(2, WALL_HEIGHT, 0).project(state().camera)
  return { x: ((ndc.x + 1) / 2) * SIZE, y: ((1 - ndc.y) / 2) * SIZE }
}

/** An event of this pointer's kind on the canvas, at the wall. */
function on(type: string, kind: 'touch' | 'mouse') {
  const { x, y } = wallPixel()
  const event = new Event(type, { bubbles: true, cancelable: true })
  const fields = { pointerType: kind, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, detail: 1, clientX: x, clientY: y, offsetX: x, offsetY: y, target: element }
  for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value })
  return event
}

async function canvasEvent(type: string, kind: 'touch' | 'mouse') {
  state().scene.updateMatrixWorld(true)
  await act(async () => element.press(on(type, kind)))
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(docWith({ a: [0, 0, 4, 0] }))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, selection: null, selected: [], toasts: [] })
  element = wrapper()
  root = createRoot(element as unknown as HTMLCanvasElement)
  await root.configure({
    gl: renderer(element) as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    state = root.render(
      <>
        <WallsLayer />
        <TouchGuard />
      </>,
    ).getState
  })
  state().camera.lookAt(0, 0, 0)
  state().camera.updateMatrixWorld()
})
afterEach(async () => {
  await act(async () => root.unmount())
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

const selected = () => useUI.getState().selection

describe('a click on a wall', () => {
  it('selects nothing for a pinch: one finger on the wall, a second lands, both lift, the first one clicks', async () => {
    const { x, y } = wallPixel()
    onWindow('pointerdown', 1, x, y)
    await canvasEvent('pointerdown', 'touch')
    onWindow('pointerdown', 2, x + 30, y)
    onWindow('pointerup', 2, x + 30, y)
    onWindow('pointerup', 1, x, y)
    await canvasEvent('pointerup', 'touch')
    await canvasEvent('click', 'touch')
    expect(selected()).toBeNull()
  })

  it('selects it for a plain finger tap', async () => {
    const { x, y } = wallPixel()
    onWindow('pointerdown', 1, x, y)
    await canvasEvent('pointerdown', 'touch')
    onWindow('pointerup', 1, x, y)
    await canvasEvent('pointerup', 'touch')
    await canvasEvent('click', 'touch')
    expect(selected()).toEqual({ kind: 'wall', id: 'a' })
  })

  it('selects it for a mouse click, as before v20', async () => {
    await act(async () => void window.dispatchEvent(on('pointerdown', 'mouse')))
    await canvasEvent('pointerdown', 'mouse')
    await canvasEvent('pointerup', 'mouse')
    await canvasEvent('click', 'mouse')
    expect(selected()).toEqual({ kind: 'wall', id: 'a' })
  })
})
