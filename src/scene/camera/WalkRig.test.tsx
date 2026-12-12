import { createRoot, events, extend, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EYE_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode } from '../../features/view/cameraMode'
import { STAND_HINT, WalkHud } from '../../hud/WalkHud'
import { useWalk } from '../walk/walkStore'
import { WALK_FOV, WalkRig } from './WalkRig'

// The real rig with frames stepped by hand, as the orbit rig's test does.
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

async function run(seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    clock += 1 / 60
    await act(async () => state().advance(clock))
  }
}

beforeEach(async () => {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null })
  chooseCameraMode('walk')
  // Looking at the lower level only, roofs off: Walk shows every level whole, roofs on.
  useUI.setState((s) => ({ viewing: s.viewing && { ...s.viewing, slice: 'ground', roofs: false }, activeLevelId: 'ground', cutaway: 'roofOff' }))
  clock = 0
  root = createRoot(element)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: 100, height: 100, top: 0, left: 0 },
    camera: { position: [10, 20, 20], fov: 35 },
  })
  await act(async () => {
    const store = root.render(<WalkRig />)
    state = store.getState
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  useUI.setState({ cameraMode: 'orbit', viewing: null })
})

/** A server render reads each store's first state, so the current one is poured into it for the render (as ActionCluster's test does). */
function hud(): string {
  const stores = [useUI, useWalk] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<WalkHud />)
  restore.forEach((undo) => undo())
  return markup
}

const camera = () => state().camera as THREE.PerspectiveCamera

describe('the walk rig', () => {
  it('shows the hint until the walker stands, and every level with the roofs', async () => {
    await run(0.1)
    expect(hud()).toContain(STAND_HINT)
    expect(useUI.getState().viewing).toMatchObject({ slice: 'l1', roofs: true })
    expect(camera().fov).toBe(WALK_FOV)
    // Nothing moves the camera before the walker stands.
    expect(camera().position.toArray()).toEqual([10, 20, 20])
  })

  it('puts the camera at the eyes of a standing walker, and the hint goes', async () => {
    useWalk.setState({ walker: { position: { x: 1, y: 0, z: 2 }, yaw: 0, pitch: 0, falling: 0 } })
    await run(0.1)
    expect(hud()).not.toContain(STAND_HINT)
    expect(camera().position.x).toBeCloseTo(1, 9)
    expect(camera().position.y).toBeCloseTo(EYE_HEIGHT, 9)
    expect(camera().position.z).toBeCloseTo(2, 9)
    // Yaw 0 looks along -z.
    const look = camera().getWorldDirection(new THREE.Vector3())
    expect(look.z).toBeCloseTo(-1, 6)
  })

  it('puts the orbit view and its lens back on leaving', async () => {
    useWalk.setState({ walker: { position: { x: 1, y: 0, z: 2 }, yaw: 1, pitch: 0.3, falling: 0 } })
    await run(0.1)
    await act(async () => root.render(null))
    expect(camera().fov).toBe(35)
    expect(camera().position.toArray()).toEqual([10, 20, 20])
    expect(useWalk.getState().walker).toBeNull()
  })

  it('shows nothing outside Walk', () => {
    useUI.setState({ cameraMode: 'orbit', viewing: null })
    expect(hud()).toBe('')
  })
})
