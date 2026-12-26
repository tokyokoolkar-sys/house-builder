import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { stairRise } from '../../core/levels'
import { stairPlan } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { stairRails } from './handrails'
import { openSides } from './openSides'
import { StairsLayer } from './StairsLayer'
import { useStairSettings } from './stairSettings'

// The tool's clicks through R3F's real event system, with a renderer that draws nothing (as WallsLayer.test).
vi.mock('@react-three/drei', () => ({ Edges: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = { width: SIZE, height: SIZE, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement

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

let root: ReconcilerRoot<HTMLCanvasElement>
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount() {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    // Straight down, with +x to the right and +z down the screen.
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    store = root.render(
      <>
        <GroundCatcher />
        <StairsLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

type Ground = [x: number, z: number]

const target = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  hasPointerCapture: () => true,
}

/** Sends one DOM pointer event aimed at a point on the ground. */
async function send(type: 'Down' | 'Up' | 'Click', [x, z]: Ground) {
  const { camera, scene, events: manager } = store.getState()
  scene.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, 0, z).project(camera)
  const offsetX = ((ndc.x + 1) / 2) * SIZE
  const offsetY = ((1 - ndc.y) / 2) * SIZE
  await act(async () => {
    const name = type === 'Click' ? ('onClick' as const) : (`onPointer${type}` as const)
    manager.handlers![name]({
      type: type.toLowerCase(),
      pointerId: 1,
      button: 0,
      buttons: type === 'Down' ? 1 : 0,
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

/** Pressed at `from`, released at `to`: the same spot for a click, apart for a camera drag. */
async function click(from: Ground, to: Ground = from) {
  await send('Down', from)
  await send('Up', to)
  await send('Click', to)
}

const stairs = () => Object.values(useHouse.getState().doc.stairs)
const labels = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.getState().setTool('stair')
  useStairSettings.setState({ width: 1, kind: 'straight', turn: 'left', split: undefined })
  await mount()
})
afterEach(async () => {
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the stair tool', () => {
  it('places a stair from a foot click and a direction click, as one commit', async () => {
    await click([1.1, -1.9])
    expect(stairs()).toEqual([])

    await click([1.4, 3])

    expect(labels()).toEqual(['Place stair'])
    expect(stairs()).toMatchObject([
      {
        levelId: 'ground',
        at: { x: 1, z: -2 },
        dir: 1,
        width: 1,
        finish: { kind: 'wood', color: '#be9060' },
      },
    ])
  })

  it('v12: places the shape the card says, with a railing', async () => {
    useStairSettings.setState({ kind: 'l', turn: 'right', width: 0.9 })
    await click([-3, -2])
    await click([3, -2])

    expect(stairs()).toMatchObject([{ at: { x: -3, z: -2 }, dir: 0, width: 0.9, kind: 'l', turn: 'right', railing: true }])
  })

  it('drops the foot on Escape, so the next click sets a new one', async () => {
    await click([1, -2])
    await act(async () => void emitToolKey('Escape'))
    await click([-3, 1])
    expect(stairs()).toEqual([])

    await click([-8, 1])

    expect(stairs()).toMatchObject([{ at: { x: -3, z: 1 }, dir: 2 }])
  })

  it('ignores a press that travelled: that was a camera drag', async () => {
    await click([5, 5], [-3, 1])
    await click([1, -2])
    await click([1, 3])

    expect(stairs()).toMatchObject([{ at: { x: 1, z: -2 } }])
  })

  it('keeps the foot after a direction click where the stair cannot stand', async () => {
    await click([9, 0])
    await click([11, 0]) // the head would leave the lot
    expect(stairs()).toEqual([])

    await click([9, 6])

    expect(stairs()).toMatchObject([{ at: { x: 9, z: 0 }, dir: 1 }])
  })
})

describe('a stair of two landings as it is drawn (SPEC v55 rules 1 and 11)', () => {
  const chalk = { kind: 'plaster' as const, color: 'chalk' as const }
  const bent: Stair = {
    id: 's',
    levelId: 'ground',
    at: { x: 0, z: 0 },
    dir: 0,
    width: 1,
    finish: { kind: 'wood', color: '#be9060' },
    bends: [
      { steps: 5, turn: 'right' },
      { steps: 4, turn: 'left' },
    ],
  }
  /** How many meshes are drawn, with this handrail and with a wall along the first flight's right, or none. */
  async function meshes(handrail: Stair['handrail'], walled: boolean) {
    const doc = emptyDoc()
    doc.stairs.s = { ...bent, handrail }
    if (walled) doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -1, z: 0.575 }, b: { x: 1.12, z: 0.575 }, bulge: 0, finish: { left: chalk, right: chalk } }
    await act(async () => useHouse.getState().load(doc))
    let count = 0
    store.getState().scene.traverse((object) => void (count += (object as THREE.Mesh).isMesh ? 1 : 0))
    return { count, doc }
  }

  it('draws every flight and landing, and the handrails "auto" has where the wall leaves them', async () => {
    const none = await meshes(undefined, false)
    await act(async () => useHouse.getState().load(emptyDoc()))
    let bare = 0
    store.getState().scene.traverse((object) => void (bare += (object as THREE.Mesh).isMesh ? 1 : 0))
    // A tread fewer than steps in each of three flights, two side rails a flight, and two boxes a landing.
    const { risers } = stairPlan({ ...bent, going: undefined }, stairRise(none.doc, bent))
    expect(none.count - bare).toBe(risers - 3 + 6 + 4)

    for (const walled of [false, true]) {
      const { count, doc } = await meshes('auto', walled)
      const rails = stairRails(doc.stairs.s, stairPlan({ ...bent, going: undefined }, stairRise(doc, bent)), openSides(doc, bent))
      // A piece between every two points and a post at each.
      expect(count - none.count).toBe(rails.reduce((sum, { points }) => sum + 2 * points.length - 1, 0))
      expect(rails.find(({ side }) => side === 'right')!.points[0].f > 1).toBe(walled)
    }
  })
})
