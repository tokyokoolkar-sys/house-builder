import { createRoot, events, extend, type ReconcilerRoot, type ThreeElements } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GroundCatcher } from './GroundCatcher'
import { groundSubscribers } from './groundPointer'
import { pointUnder } from './walk/pointUnder'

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

type Handlers = Awaited<ReturnType<typeof mount>>

/** One event at a spot on the canvas, as the browser would send it. */
function at(handlers: Handlers, name: 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onClick', [offsetX, offsetY]: [number, number], buttons = 0) {
  const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }
  handlers[name]({ type: name, pointerId: 1, button: 0, buttons, offsetX, offsetY, target, stopPropagation: () => {}, preventDefault: () => {} } as unknown as PointerEvent)
}

/** A left click in the middle of the canvas, as the browser would send it. */
function click(handlers: Handlers) {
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

  describe('seen low, where a ray meets the ground off the lot or not at all', () => {
    const GROUND: [number, number] = [50, 90]
    const OFF: [number, number] = [50, 55]
    const SKY: [number, number] = [50, 10]
    /** the camera 2 m up at the lot's edge, looking along the ground: the lower half is ground, the upper sky */
    async function low() {
      const handlers = await mount(null)
      const camera = root.render(<GroundCatcher />).getState().camera
      camera.up.set(0, 1, 0)
      camera.position.set(0, 2, 12)
      camera.lookAt(0, 2, 0)
      camera.updateMatrixWorld()
      return handlers
    }
    /** hover, a press and click, and a drag off the lot and back, everywhere */
    function everything(handlers: Handlers) {
      for (const spot of [GROUND, OFF, SKY]) {
        at(handlers, 'onPointerMove', spot)
        at(handlers, 'onPointerDown', spot, 1)
        at(handlers, 'onPointerUp', spot)
        at(handlers, 'onClick', spot)
      }
      at(handlers, 'onPointerDown', GROUND, 1)
      for (const spot of [OFF, SKY, GROUND]) at(handlers, 'onPointerMove', spot, 1)
      at(handlers, 'onPointerUp', OFF)
    }
    const listener = (heard: unknown[], elsewhere?: () => { x: number; z: number } | null) => {
      const point: { current: { x: number; z: number } | null } = { current: null }
      const hear = (name: string) => (p: { x: number; z: number }) => void heard.push([name, p.x.toFixed(3), p.z.toFixed(3)])
      return { height: 0, point, handlers: { current: { onDown: hear('down'), onMove: hear('move'), onUp: hear('up'), onClick: hear('click'), ...(elsewhere ? { elsewhere } : {}) } } }
    }

    it('tells one that asks for nothing exactly what it told it before, also beside one that asks', async () => {
      groundSubscribers.clear()
      const [alone, beside, asks]: unknown[][] = [[], [], []]
      const handlers = await low()
      const first = listener(alone)
      groundSubscribers.add(first)
      everything(handlers)
      const last = first.point.current
      groundSubscribers.clear()
      const second = listener(beside)
      groundSubscribers.add(second)
      groundSubscribers.add(listener(asks, () => ({ x: 1, z: 2 })))
      everything(handlers)
      expect(beside).toEqual(alone)
      expect(second.point.current).toEqual(last)
      // On the lot all four; off it and in the sky nothing but what a drag from the lot brings.
      expect(alone.map((call) => (call as string[])[0])).toEqual(['move', 'down', 'up', 'click', 'up', 'down', 'move', 'move', 'up'])
      expect(asks.filter((call) => (call as string[])[1] === '1.000').map((call) => (call as string[])[0])).toEqual(['move', 'down', 'click', 'move', 'down', 'click', 'move'])
    })

    it('puts nothing in the sky for a ray that is not the pointer’s, such as Walk’s first click', async () => {
      groundSubscribers.clear()
      groundSubscribers.add(listener([], () => ({ x: 1, z: 2 })))
      await low()
      const { camera, scene } = root.render(<GroundCatcher />).getState()
      expect(pointUnder(camera, scene, new THREE.Vector2(0, 0.8))).toBeNull()
    })

    it('has no point left for one that asks when the pointer is on nothing of its own, or leaves the picture', async () => {
      groundSubscribers.clear()
      let own: { x: number; z: number } | null = { x: 1, z: 2 }
      const heard: unknown[] = []
      const asking = listener(heard, () => own)
      groundSubscribers.add(asking)
      const handlers = await low()
      at(handlers, 'onPointerMove', SKY)
      expect(asking.point.current).toEqual(own)
      own = null
      at(handlers, 'onPointerMove', SKY)
      expect(asking.point.current).toBeNull()
      at(handlers, 'onPointerDown', SKY, 1)
      at(handlers, 'onPointerUp', SKY)
      at(handlers, 'onClick', SKY)
      expect(heard).toHaveLength(1)
      own = { x: 1, z: 2 }
      at(handlers, 'onPointerMove', SKY)
      handlers.onPointerLeave({} as PointerEvent)
      expect(asking.point.current).toBeNull()
    })
  })
})
