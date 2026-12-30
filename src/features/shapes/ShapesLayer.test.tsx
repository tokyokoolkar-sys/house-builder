import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { SelectLayer } from '../../hud/SelectLayer'
import { newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'
import { useShapeTool } from './shapeToolStore'

// The tool's clicks through R3F's real event system, with a renderer that draws nothing (as StairsLayer.test).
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
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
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
        <SelectLayer />
        <ShapesLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

type Ground = [x: number, z: number]
const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }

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

async function click(at: Ground) {
  await send('Down', at)
  await send('Up', at)
  await send('Click', at)
}

const shapes = () => Object.values(useHouse.getState().doc.shapes)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
/** The ids of the shapes the scene draws as pickable meshes. */
function drawn(): string[] {
  const ids: string[] = []
  store.getState().scene.traverse((object) => {
    const tag = object instanceof THREE.Mesh ? pickOf(object) : null
    if (tag && 'selection' in tag && tag.selection.kind === 'shape') ids.push(tag.selection.id)
  })
  return ids
}

async function load(...placed: FreeShape[]) {
  const doc: HouseDoc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  for (const shape of placed) doc.shapes[shape.id] = shape
  await act(async () => useHouse.getState().load(doc))
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'shape', activeLevelId: 'ground', selection: null, selected: [], toasts: [], gridSizes: { wall: 1, shape: 0.5 } })
  useShapeTool.setState({ kind: 'box', mode: 'solid' })
  await mount()
})
afterEach(async () => {
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the shape tool', () => {
  it('places a 1 m plaster shape on the point grid, in one commit, and selects it', async () => {
    await act(async () => useShapeTool.getState().setKind('cylinder'))
    await click([1.1, -1.9])
    expect(labels()).toEqual(['Add shape'])
    expect(shapes()).toMatchObject([
      {
        levelId: 'ground',
        kind: 'cylinder',
        mode: 'solid',
        at: { x: 1, z: -2 },
        lift: 0,
        size: { x: 1, y: 1, z: 1 },
        rotation: { yaw: 0, pitch: 0, roll: 0 },
        finish: { kind: 'plaster', color: 'chalk' },
      },
    ])
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: shapes()[0].id })
    expect(useUI.getState().tool).toBe('shape')
  })

  it('places a cut when the card says Cut', async () => {
    await act(async () => useShapeTool.getState().setMode('cut'))
    await click([0, 0])
    expect(shapes()).toMatchObject([{ mode: 'cut' }])
  })

  it('places nothing with the knife yet', async () => {
    await act(async () => useShapeTool.getState().setKind('knife'))
    await click([0, 0])
    expect(shapes()).toEqual([])
  })

  it('refuses a spot off the lot, with the placing toast', async () => {
    await click([12.4, 0])
    expect(shapes()).toEqual([])
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Everything must stay on the lot'])
  })
})

describe('the shapes on the select tool', () => {
  beforeEach(() => void useUI.setState({ tool: 'select' }))

  it('one just placed is in the way of no other on another storey', async () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    await act(async () => useHouse.getState().load(doc))
    await act(async () => useUI.getState().setTool('shape'))
    // Straight under the eye, so that it is the same place upstairs.
    await click([0, 0])
    await click([0, 0])
    expect(shapes()).toHaveLength(1)
    await act(async () => useUI.setState({ activeLevelId: 'up' }))
    await click([0, 0])
    expect(shapes().map(({ levelId }) => levelId)).toEqual(['ground', 'up'])
  })

  it('selects a solid shape that is clicked', async () => {
    await load(newShape('s', 'ground', 'box', 'solid', { x: 3, z: 3 }))
    await click([3, 3])
    expect(useUI.getState().selection).toEqual({ kind: 'shape', id: 's' })
  })

  it('draws no cut until it is selected, and draws it then', async () => {
    await load(newShape('c', 'ground', 'box', 'cut', { x: 3, z: 3 }))
    expect(drawn()).toEqual([])
    await act(async () => useUI.getState().setSelection({ kind: 'shape', id: 'c' }))
    expect(drawn()).toEqual(['c'])
  })

  it('shows every cut while the shape tool is out', async () => {
    await load(newShape('c', 'ground', 'box', 'cut', { x: 3, z: 3 }))
    await act(async () => useUI.getState().setTool('shape'))
    expect(drawn()).toEqual(['c'])
  })

  it('hides shapes above the active level, and shows those below', async () => {
    await load(newShape('up', 'l1', 'box', 'solid', { x: 3, z: 3 }), newShape('down', 'ground', 'box', 'solid', { x: -3, z: 3 }))
    expect(drawn()).toEqual(['down'])
    await act(async () => useUI.getState().setActiveLevel('l1'))
    expect(drawn().sort()).toEqual(['down', 'up'])
  })
})
