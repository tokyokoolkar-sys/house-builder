// Drives R3F's real event system for tests, with a renderer that draws nothing.
// The camera looks straight down, with +x to the right and +z down the screen.
import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act, createElement, Fragment, type ReactNode } from 'react'
import * as THREE from 'three'
import { GroundCatcher } from '../../scene/GroundCatcher'

extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

/** the rig's screen is this many pixels square */
export const SIZE = 100

export type World = [x: number, y: number, z: number]

type EventName = 'Down' | 'Move' | 'Up' | 'Click' | 'DoubleClick'

/** `screen`: its size in pixels, for what goes by how large things are on one. */
export async function mountScene(content: ReactNode, screen = { width: SIZE, height: SIZE }) {
  const canvas = {
    ...screen,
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
  const root: ReconcilerRoot<HTMLCanvasElement> = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { ...screen, top: 0, left: 0 },
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  let store!: ReturnType<typeof root.render>
  await act(async () => {
    store = root.render(createElement(Fragment, null, createElement(GroundCatcher), content))
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()

  const target = Object.assign(new EventTarget(), { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true })

  /** Sends one DOM pointer event aimed at a world point; `ctrlKey` held as Ctrl is (object snapping off), `shiftKey` as Shift. */
  async function send(type: EventName, [x, y, z]: World, buttons = 0, ctrlKey = false, shiftKey = false) {
    const { camera, scene, events: manager } = store.getState()
    scene.updateMatrixWorld(true)
    const ndc = new THREE.Vector3(x, y, z).project(camera)
    const name = type === 'Click' || type === 'DoubleClick' ? (`on${type}` as const) : (`onPointer${type}` as const)
    const offsetX = ((ndc.x + 1) / 2) * screen.width
    const offsetY = ((1 - ndc.y) / 2) * screen.height
    // As on a page: the canvas hears it before R3F on its wrapper does, and may keep it.
    const heard = new Event(type === 'Click' ? 'click' : `pointer${type.toLowerCase()}`)
    if (type !== 'DoubleClick') target.dispatchEvent(heard)
    if (heard.cancelBubble) return
    await act(async () => {
      manager.handlers![name]({
        type: type === 'DoubleClick' ? 'dblclick' : type.toLowerCase(),
        pointerId: 1,
        button: 0,
        buttons,
        shiftKey,
        ctrlKey,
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

  return {
    send,
    camera: () => store.getState().camera,
    async click(at: World) {
      await send('Down', at, 1)
      await send('Up', at)
      await send('Click', at)
    },
    /** One frame, for useFrame work. */
    frame: () => act(async () => store.getState().advance(1)),
    /** Every object in the scene that passes, with world matrices up to date. */
    find<T extends THREE.Object3D>(passes: (object: THREE.Object3D) => object is T): T[] {
      const found: T[] = []
      const { scene } = store.getState()
      scene.updateMatrixWorld(true)
      scene.traverse((o) => {
        if (passes(o)) found.push(o)
      })
      return found
    },
    render: (next: ReactNode) => act(async () => void root.render(createElement(Fragment, null, createElement(GroundCatcher), next))),
    unmount: () => act(async () => root.unmount()),
  }
}

export type Rig = Awaited<ReturnType<typeof mountScene>>

export const isMesh = (o: THREE.Object3D): o is THREE.Mesh => o instanceof THREE.Mesh

/** The world-space box around a mesh's geometry. */
export function worldBox(mesh: THREE.Mesh): THREE.Box3 {
  mesh.geometry.computeBoundingBox()
  return mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld)
}
