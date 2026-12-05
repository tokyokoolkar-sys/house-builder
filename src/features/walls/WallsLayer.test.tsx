import { createRoot, events, extend, type ReconcilerRoot, type ThreeEvent } from '@react-three/fiber'
import { act, useEffect } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_POP, WALL_CUT_HEIGHT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { useCutStore, useWallCutHeight } from './cutStore'
import { addOpening, docWith } from './testDocs'
import { useWallPointer } from './wallPointer'
import type { WallHit } from './wallMath'
import { WallsLayer } from './WallsLayer'

// Drives R3F's real event system, with a renderer that draws nothing. The
// length label is DOM, which there is none of here.
vi.mock('@react-three/drei', () => ({ Html: () => null }))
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
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount(extra?: React.ReactNode) {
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
        <WallsLayer />
        {extra}
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

type World = [x: number, y: number, z: number]

const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }

/** Sends one DOM pointer event aimed at a world point. */
async function send(type: 'Down' | 'Move' | 'Up' | 'Click', [x, y, z]: World, buttons = 0, shiftKey = false) {
  const { camera, scene, events: manager } = store.getState()
  scene.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, y, z).project(camera)
  const name = type === 'Click' ? 'onClick' : (`onPointer${type}` as const)
  await act(async () => {
    manager.handlers![name]({
      type: type.toLowerCase(),
      pointerId: 1,
      button: 0,
      buttons,
      shiftKey,
      offsetX: ((ndc.x + 1) / 2) * SIZE,
      offsetY: ((1 - ndc.y) / 2) * SIZE,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    } as unknown as PointerEvent)
  })
}

async function click(at: World) {
  await send('Down', at, 1)
  await send('Up', at)
  await send('Click', at)
}

async function drag([x1, z1]: [number, number], [x2, z2]: [number, number]) {
  await send('Down', [x1, 0, z1], 1)
  await send('Move', [x2, 0, z2], 1)
  await send('Up', [x2, 0, z2])
}

/** The browser bubbles a release to the window after the canvas has handled it. */
async function releaseOnWindow() {
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
}

const doc = () => useHouse.getState().doc
const walls = () => Object.values(doc().walls)
const meshes = () => {
  const found: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>[] = []
  store.getState().scene.traverse((o) => {
    if (o instanceof THREE.Mesh && Array.isArray(o.material)) found.push(o as (typeof found)[number])
  })
  return found
}

/** The ground behind the walls, to see what gets through to it. */
const ground = { onClick: vi.fn(), onMove: vi.fn() }
const spy = { height: 0, handlers: { current: ground }, point: { current: null } }

function setUp(tool: ToolId, initial = emptyDoc()) {
  useHouse.getState().load(initial)
  useUI.getState().setTool(tool)
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({ tool: 'select', selection: null, cutaway: 'up', toasts: [] })
  useCutStore.setState({ cut: new Set() })
})
afterEach(async () => {
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('drawing tools', () => {
  it('raises four walls from one drag, as one undo step', async () => {
    setUp('room')
    await mount()
    await drag([-2.2, -1.9], [2.1, 1.2])
    expect(walls()).toHaveLength(4)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Draw room'])
    await act(async () => useHouse.getState().undo())
    expect(walls()).toHaveLength(0)
    await act(async () => useHouse.getState().redo())
    expect(walls()).toHaveLength(4)
  })

  it('draws a wall that starts on another wall, splitting it', async () => {
    setUp('wall', docWith({ w: [-2, 0, 2, 0] }))
    await mount()
    await drag([0, 0], [0.3, 3])
    expect(walls()).toHaveLength(3)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Draw wall'])
  })

  it('draws on a 45° ray, and to any grid point with Shift', async () => {
    setUp('wall')
    await mount()
    await drag([0, 0], [2.9, 2.2])
    await send('Down', [-1, 0, 0], 1)
    await send('Move', [-3.9, 0, 1.2], 1, true)
    await send('Up', [-3.9, 0, 1.2], 0, true)
    expect(walls().map((w) => w.b)).toEqual([
      { x: 3, z: 3 },
      { x: -4, z: 1 },
    ])
  })

  it('commits nothing for a press and release on one grid point', async () => {
    setUp('wall')
    await mount()
    await drag([1, 1], [1.2, 1.1])
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it('cancels the drag on Escape', async () => {
    setUp('wall')
    await mount()
    await send('Down', [0, 0, 0], 1)
    await send('Move', [3, 0, 0], 1)
    await act(async () => void emitToolKey('Escape'))
    await send('Up', [3, 0, 0])
    expect(walls()).toHaveLength(0)
  })

  it('toasts instead of committing a wall through a door', async () => {
    setUp('wall', addOpening(docWith({ w: [-2, 0, 2, 0] }), 'door', 'w', 2))
    await mount()
    await drag([0, -2], [0, 2])
    expect(useHouse.getState().canUndo).toBe(false)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(["Walls can't cross a door or window"])
  })

  it('commits a release that points above the horizon, where the ground hears nothing', async () => {
    setUp('wall')
    await mount()
    // A low camera, so that part of the view is sky.
    store.getState().camera.position.set(0, 3.5, 19.7)
    store.getState().camera.up.set(0, 1, 0)
    store.getState().camera.lookAt(0, 0, 0)
    store.getState().camera.updateMatrixWorld()
    await send('Down', [0, 0, 0], 1)
    await send('Move', [0, 0, -8], 1)
    await send('Up', [0, 10, -20])
    await releaseOnWindow()
    expect(walls().map((w) => [w.a, w.b])).toEqual([[{ x: 0, z: 0 }, { x: 0, z: -8 }]])
  })

  it('commits once when both the ground and the window hear the release', async () => {
    setUp('wall')
    await mount()
    await drag([0, 0], [3, 0])
    await releaseOnWindow()
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('marks the grid point under the cursor', async () => {
    setUp('wall')
    await mount()
    await send('Move', [2.3, 0, -1.2])
    await act(async () => store.getState().advance(1))
    const markers: THREE.Object3D[] = []
    store.getState().scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.SphereGeometry) markers.push(o)
    })
    expect(markers).toHaveLength(1)
    expect(markers[0].visible).toBe(true)
    expect([markers[0].position.x, markers[0].position.z]).toEqual([2, -1])
  })

  it('shows a ghost while dragging, red where the wall cannot go', async () => {
    setUp('wall', addOpening(docWith({ w: [-2, 0, 2, 0] }), 'door', 'w', 2))
    await mount()
    const ghostColors = () => {
      const colors: string[] = []
      store.getState().scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BoxGeometry)) return
        if (o.material instanceof THREE.MeshBasicMaterial) colors.push(`#${o.material.color.getHexString()}`)
      })
      return colors
    }
    await send('Down', [0, 0, -2], 1)
    await send('Move', [0, 0, -1], 1)
    expect(ghostColors()).toEqual([COLOR_POP])
    await send('Move', [0, 0, 2], 1)
    expect(ghostColors()).toEqual(['#e5484d'])
    await send('Up', [0, 0, 2])
    expect(ghostColors()).toEqual([])
  })
})

describe('wall meshes', () => {
  const one = () => docWith({ w: [-2, 0, 2, 0] })
  const onTop: World = [1, WALL_HEIGHT, 0]

  it('selects the clicked wall and keeps the click from the ground', async () => {
    setUp('select', one())
    await mount()
    groundSubscribers.add(spy)
    await click(onTop)
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'w' })
    expect(ground.onClick).not.toHaveBeenCalled()
    expect(meshes()[0].material[5].emissiveIntensity).toBeGreaterThan(0)
    await act(async () => useHouse.getState().deleteSelection())
    expect(meshes()).toHaveLength(0)
  })

  it('stays out of the way under a drawing tool', async () => {
    setUp('wall', one())
    await mount()
    groundSubscribers.add(spy)
    await send('Move', onTop)
    await click(onTop)
    expect(ground.onMove).toHaveBeenCalled()
    expect(ground.onClick).toHaveBeenCalled()
    expect(useUI.getState().selection).toBeNull()
  })

  it.each<ToolId>(['opening', 'paint'])('reports hover and click to the %s tool', async (tool) => {
    const onMove = vi.fn<(hit: WallHit | null) => void>()
    const onClick = vi.fn<(hit: WallHit, event: ThreeEvent<MouseEvent>) => void>()
    function Listener() {
      useWallPointer(true, { onMove, onClick })
      return null
    }
    setUp(tool, one())
    await mount(<Listener />)
    groundSubscribers.add(spy)
    const leftOfAxis: World = [1, WALL_HEIGHT, -0.05]
    await send('Move', leftOfAxis)
    const hit = onMove.mock.lastCall![0]!
    expect(hit).toMatchObject({ wallId: 'w', side: 'left' })
    expect(hit.along).toBeCloseTo(3)
    expect(hit.y).toBeCloseTo(WALL_HEIGHT)
    await send('Move', [1, WALL_HEIGHT, 0.05])
    expect(onMove.mock.lastCall![0]).toMatchObject({ side: 'right' })
    await click(leftOfAxis)
    expect(onClick).toHaveBeenCalledOnce()
    expect(ground.onClick).not.toHaveBeenCalled()
    expect(ground.onMove).not.toHaveBeenCalled()
    await send('Move', [0, 0, 5])
    expect(onMove.mock.lastCall![0]).toBeNull()
  })

  it('changes how it answers the pointer when the tool changes', async () => {
    const onClick = vi.fn()
    function Listener() {
      useWallPointer(true, { onClick })
      return null
    }
    setUp('wall', one())
    await mount(<Listener />)
    for (const tool of ['paint', 'select', 'room', 'select', 'opening'] as const) {
      vi.clearAllMocks()
      await act(async () => useUI.getState().setTool(tool))
      groundSubscribers.add(spy)
      await click(onTop)
      expect([tool, onClick.mock.calls.length]).toEqual([tool, tool === 'paint' || tool === 'opening' ? 1 : 0])
      expect([tool, useUI.getState().selection?.id]).toEqual([tool, tool === 'select' ? 'w' : undefined])
      expect([tool, ground.onClick.mock.calls.length]).toEqual([tool, tool === 'room' ? 1 : 0])
    }
  })

  it('cuts holes, paints each side and drops to the cut height', async () => {
    const initial = addOpening(one(), 'door', 'w', 2)
    initial.walls.w.paint = { left: 'sage', right: 'ink' }
    setUp('select', initial)
    await mount()
    expect(meshes()).toHaveLength(3)
    const [, , , , right, left] = meshes()[0].material
    expect(`#${left.color.getHexString()}`).toBe('#9db08c')
    expect(`#${right.color.getHexString()}`).toBe('#363a45')
    expect(meshes()[0].geometry.parameters).toMatchObject({ height: WALL_HEIGHT, depth: WALL_THICKNESS })
    await act(async () => useUI.getState().setCutaway('down'))
    expect(meshes()).toHaveLength(2)
    expect(meshes().map((m) => m.geometry.parameters.height)).toEqual([WALL_CUT_HEIGHT, WALL_CUT_HEIGHT])
  })

  it('cuts away the near walls from the camera position, each frame', async () => {
    setUp('select', docWith({ north: [-2, -2, 2, -2], south: [-2, 2, 2, 2] }))
    useUI.getState().setCutaway('cutaway')
    await mount()
    store.getState().camera.position.set(0, 8, 10)
    await act(async () => store.getState().advance(1))
    expect([...useCutStore.getState().cut]).toEqual(['south'])
  })

  it('has the right walls cut the moment the cutaway is switched on', async () => {
    // South first, so that its mesh is the first one.
    setUp('select', docWith({ south: [-2, 2, 2, 2], north: [-2, -2, 2, -2] }))
    await mount()
    // The camera moves while the walls are up; no frame follows the switch.
    store.getState().camera.position.set(0, 8, 10)
    await act(async () => store.getState().advance(1))
    expect(meshes()[0].geometry.parameters.height).toBe(WALL_HEIGHT)
    await act(async () => useUI.getState().setCutaway('cutaway'))
    expect(meshes()[0].geometry.parameters.height).toBe(WALL_CUT_HEIGHT)
  })

  /** wall meshes built from prisms: not boxes, one per wall */
  const solids = () => meshes().filter((m) => !(m.geometry instanceof THREE.BoxGeometry))

  it('builds a curved wall as one band, painted per side, and picks it along the arc', async () => {
    const initial = docWith({ w: [-2, 0, 2, 0] })
    initial.walls.w.bulge = 2
    initial.walls.w.paint = { left: 'sage', right: 'ink' }
    const onClick = vi.fn<(hit: WallHit) => void>()
    function Listener() {
      useWallPointer(true, { onClick })
      return null
    }
    setUp('paint', initial)
    await mount(<Listener />)
    expect(meshes()).toHaveLength(1)
    const colours = (meshes()[0].material as THREE.MeshStandardMaterial[]).map((m) => `#${m.color.getHexString()}`)
    expect(colours).toEqual(['#f3efe6', '#9db08c', '#363a45'])
    // The top of the band, at the head of the circle, just outside its centre line.
    await click([0, WALL_HEIGHT, -2.04])
    const [hit] = onClick.mock.lastCall!
    expect(hit.side).toBe('left')
    expect(hit.along).toBeCloseTo(Math.PI, 1)
    await act(async () => useUI.getState().setCutaway('down'))
    solids()[0].geometry.computeBoundingBox()
    expect(solids()[0].geometry.boundingBox!.max.y).toBeCloseTo(WALL_CUT_HEIGHT)
  })

  it('mitres a slanted corner and keeps the axis wall selectable', async () => {
    setUp('select', docWith({ x: [-3, 0, 0, 0], d: [0, 0, 3, 3] }))
    await mount()
    expect(solids()).toHaveLength(2)
    await click([-1.5, WALL_HEIGHT, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'x' })
  })

  it('re-renders a useWallCutHeight caller only when its own wall changes', async () => {
    const seen: number[] = []
    function Probe() {
      const height = useWallCutHeight('w')
      useEffect(() => void seen.push(height))
      return null
    }
    setUp('select', one())
    useUI.getState().setCutaway('cutaway')
    await mount(<Probe />)
    await act(async () => useCutStore.setState({ cut: new Set(['other']) }))
    await act(async () => useUI.getState().setCutaway('up'))
    await act(async () => useUI.getState().setCutaway('down'))
    await act(async () => useUI.getState().setCutaway('cutaway'))
    expect(seen).toEqual([WALL_HEIGHT, WALL_CUT_HEIGHT, WALL_HEIGHT])
  })
})
