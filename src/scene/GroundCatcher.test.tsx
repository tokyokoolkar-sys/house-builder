import { createRoot, events, extend, type ReconcilerRoot, type ThreeElements } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GroundCatcher } from './GroundCatcher'
import { groundSubscribers } from './groundPointer'

// Drives R3F's real event system, with a renderer that draws nothing.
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
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>

async function mount(extra: React.ReactNode) {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: [0, 10, 0], up: [0, 0, -1] },
  })
  let store!: ReturnType<typeof root.render>
  await act(async () => {
    store = root.render(
      <>
        <GroundCatcher />
        {extra}
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
  store.getState().scene.updateMatrixWorld(true)
  return store.getState().events.handlers!
}

/** A left click in the middle of the canvas, as the browser would send it. */
function click(handlers: Awaited<ReturnType<typeof mount>>) {
  const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }
  const event = (type: string, buttons: number) =>
    ({
      type,
      pointerId: 1,
      button: 0,
      buttons,
      offsetX: SIZE / 2,
      offsetY: SIZE / 2,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    }) as unknown as PointerEvent
  handlers.onPointerDown(event('pointerdown', 1))
  handlers.onPointerUp(event('pointerup', 0))
  handlers.onClick(event('click', 0))
}

const onDown = vi.fn()
const onClick = vi.fn()
const subscriber = { height: 0, handlers: { current: { onDown, onClick } }, point: { current: null } }

const box = (props: ThreeElements['mesh']) => (
  <mesh position-y={1} {...props}>
    <boxGeometry args={[2, 2, 2]} />
    <meshBasicMaterial />
  </mesh>
)

beforeEach(() => {
  vi.clearAllMocks()
  groundSubscribers.add(subscriber)
})
afterEach(async () => {
  groundSubscribers.clear()
  await act(async () => root.unmount())
})

describe('GroundCatcher', () => {
  it('reports a click on the bare ground', async () => {
    click(await mount(null))
    expect(onDown).toHaveBeenCalledOnce()
    expect(onClick).toHaveBeenCalledOnce()
    expect(onClick.mock.calls[0][0].x).toBeCloseTo(0)
  })

  it('does not hear a click that a mesh in front stopped', async () => {
    const select = vi.fn()
    const handlers = await mount(
      box({
        onClick: (event) => {
          event.stopPropagation()
          select()
        },
      }),
    )
    click(handlers)
    expect(select).toHaveBeenCalledOnce()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('gives presses and clicks only to an exclusive subscriber while one is there, and to all again after', async () => {
    const pickDown = vi.fn()
    const pickClick = vi.fn()
    const picker = { height: 0, handlers: { current: { onDown: pickDown, onClick: pickClick } }, point: { current: null }, exclusive: true }
    groundSubscribers.add(picker)
    const handlers = await mount(null)
    click(handlers)
    expect(pickDown).toHaveBeenCalledOnce()
    expect(pickClick).toHaveBeenCalledOnce()
    expect(onDown).not.toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
    groundSubscribers.delete(picker)
    click(handlers)
    expect(onClick).toHaveBeenCalledOnce()
    expect(pickClick).toHaveBeenCalledOnce()
  })
})
