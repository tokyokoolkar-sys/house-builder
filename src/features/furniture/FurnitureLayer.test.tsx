import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Furniture, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { useFurnitureGhost } from './furnitureGhostStore'
import * as plants from './geometry/plants'
import { FurnitureLayer } from './FurnitureLayer'
import { pickFurniture, pickPlantShape, useFurnitureTool } from './furnitureToolStore'
import { trimLook } from '../../scene/group/heldLook'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { plantSeed } from './plantShapes'

// The layer and the tool's clicks through R3F's real event system, with a renderer that draws nothing (as StairsLayer.test).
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
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount(withGround = true) {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    store = root.render(
      <>
        {withGround ? <GroundCatcher /> : null}
        <FurnitureLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

const target = { setPointerCapture: () => {}, releasePointerCapture: () => {}, hasPointerCapture: () => true }

async function send(type: 'Down' | 'Up' | 'Click' | 'Move', [x, z]: [number, number], buttons?: number) {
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
      buttons: buttons ?? (type === 'Down' ? 1 : 0),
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

async function click(at: [number, number]) {
  await send('Down', at)
  await send('Up', at)
  await send('Click', at)
}

const meshes = () => {
  const found: THREE.Mesh[] = []
  store.getState().scene.traverse((node) => {
    if (node instanceof THREE.Mesh) found.push(node)
  })
  return found
}
const bed = (more: Partial<Furniture> = {}): Furniture => ({
  id: 'b',
  levelId: 'ground',
  kind: 'bed-double',
  at: { x: 1, z: -1 },
  rotationDeg: 90,
  width: 1.2,
  depth: 2,
  height: 1,
  ...more,
})
const load = (doc: HouseDoc) => act(async () => useHouse.getState().load(doc))
const pieces = () => Object.values(useHouse.getState().doc.furniture)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [] })
  pickFurniture(null)
})
afterEach(async () => {
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the furniture layer (SPEC v18 rule 4)', () => {
  it('draws nothing for a house with no furniture', async () => {
    await mount(false)
    expect(meshes()).toEqual([])
    expect(store.getState().scene.children.length).toBe(0)
  })

  it('draws one mesh for one piece: its body, turned, standing on its floor', async () => {
    await mount(false)
    await load({ ...emptyDoc(), furniture: { b: bed() } })
    const [mesh, ...rest] = meshes()
    expect(rest).toEqual([])
    expect(mesh.position.toArray()).toEqual([1, 0, -1])
    expect(mesh.rotation.y).toBeCloseTo(-Math.PI / 2, 9)
    expect(mesh.scale.x).toBe(1)
    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox!
    expect(box.min.toArray().map((v) => +v.toFixed(6))).toEqual([-0.6, 0, -1])
    expect(box.max.toArray().map((v) => +v.toFixed(6))).toEqual([0.6, 1, 1])
    expect(mesh.userData.pick).toEqual({ selection: { kind: 'furniture', id: 'b' }, part: 'body' })
  })

  it('mirrors a mirrored piece, lifts one by its base, and hides a hidden one', async () => {
    await mount(false)
    await load({ ...emptyDoc(), furniture: { b: bed({ mirrored: true, base: 0.3 }), h: bed({ id: 'h', hidden: true }) } })
    const [mesh, ...rest] = meshes()
    expect(rest).toEqual([])
    expect(mesh.scale.x).toBe(-1)
    expect(mesh.position.y).toBeCloseTo(0.3, 9)
  })

  it('grows no plant that is not shown (SPEC v52)', async () => {
    const tree = (id: string, more: Partial<Furniture> = {}) => bed({ id, kind: 'tree', width: 4, depth: 4, height: 6, ...more })
    const grown = vi.spyOn(plants, 'buildPlantGeometry')
    useHouse.getState().load({ ...emptyDoc(), furniture: { seen: tree('seen'), gone: tree('gone', { hidden: true }) } })
    await mount(false)
    expect(meshes()).toHaveLength(1)
    expect(grown).toHaveBeenCalledTimes(1)
    grown.mockRestore()
  })

  it('leaves out the pieces of a level above the active one', async () => {
    await mount(false)
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.furniture.b = bed({ levelId: 'l1' })
    await load(doc)
    expect(meshes()).toEqual([])
    await act(async () => useUI.setState({ activeLevelId: 'l1' }))
    expect(meshes()).toHaveLength(1)
    expect(meshes()[0].position.y).toBeCloseTo(3.2, 9)
  })
})

describe('the furniture tool (SPEC v18 rule 4)', () => {
  beforeEach(async () => {
    useUI.getState().setTool('furniture')
    await mount()
  })

  it('places nothing before a kind is picked', async () => {
    await click([1, 1])
    expect(pieces()).toEqual([])
  })

  it('places the picked kind at the click, one commit each, and keeps the pick', async () => {
    pickFurniture('desk')
    await click([1.37, -2.11])
    await click([-3, 2])
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Place furniture', 'Place furniture'])
    const placed = pieces().sort((a, b) => b.at.x - a.at.x)
    expect(placed).toHaveLength(2)
    expect(placed[0]).toMatchObject({ kind: 'desk', levelId: 'ground', rotationDeg: 0, width: 1.2, depth: 0.6, height: 0.75 })
    expect(placed[0].at.x).toBeCloseTo(1.37, 1)
    expect(placed[0].at.z).toBeCloseTo(-2.11, 1)
    expect(useFurnitureTool.getState().picked).toBe('desk')
  })

  it('leaves Esc to the hand, which it empties, and keeps the piece for the next time', async () => {
    pickFurniture('wc')
    expect(emitToolKey('Escape')).toBe(false)
    expect(useFurnitureTool.getState().picked).toBe('wc')
  })

  it('shows nothing over the one just placed until the pointer is away from it, and a double click places one (SPEC v57 rule 8)', async () => {
    pickFurniture('sofa-3')
    await send('Move', [1, 1])
    expect(useFurnitureGhost.getState().ghost).not.toBeNull()
    await click([1, 1])
    expect(useFurnitureGhost.getState().ghost).toBeNull()
    await click([1.1, 1])
    expect(pieces()).toHaveLength(1)
    await send('Move', [1.8, 1])
    expect(useFurnitureGhost.getState().ghost).not.toBeNull()
    await click([1.8, 1])
    expect(pieces()).toHaveLength(2)
  })

  it('is drawn in what it wears once it stands', async () => {
    pickFurniture('sofa-3')
    useFurnitureTool.setState({ used: { 'sofa-3': { finish: { kind: 'painted', color: 'forest' } } } })
    await send('Move', [1, 1])
    const own = trimLook({ kind: 'painted', color: 'forest' }, false)
    expect(meshes().filter((mesh) => mesh.material === own)).toHaveLength(1)
    pickFurniture('shrub')
    await send('Move', [2, 1])
    expect(meshes().filter((mesh) => mesh.material === PLANT_MATERIAL)).toHaveLength(1)
    useFurnitureTool.setState({ used: {} })
  })
})


describe('placing with snaps and turns (SPEC v18 rule 7)', () => {
  // One wall along +x from (-4, 0) to (4, 0), faces at z = ±0.075.
  beforeEach(async () => {
    useHouse.getState().load(docWith({ n: [-4, 0, 4, 0] }))
    useUI.getState().setTool('furniture')
    await mount()
  })

  it('a ghost follows the pointer through the snap, and the click places exactly it', async () => {
    pickFurniture('bed-double')
    await send('Move', [1, -1.2])
    const ghost = useFurnitureGhost.getState().ghost!
    expect(ghost).toMatchObject({ kind: 'bed-double', rotationDeg: 180 })
    expect(ghost.at.z).toBeCloseTo(-1.075, 6)
    // The ground's own catcher plane and the ghost's own zone patches (SPEC v18 rule 10) aside, the ghost is the one mesh.
    const drawn = meshes().filter((mesh) => !(mesh.geometry instanceof THREE.PlaneGeometry) && !(mesh.material instanceof THREE.MeshBasicMaterial))
    expect(drawn).toHaveLength(1)
    expect((drawn[0].material as THREE.Material).transparent).toBe(true)
    await click([1, -1.2])
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Place furniture'])
    const [placed] = pieces()
    expect(placed.rotationDeg).toBe(ghost.rotationDeg)
    expect(placed.at).toEqual(ghost.at)
  })

  it('R turns the ghost a quarter, against a wall and free; the turn holds against the wall', async () => {
    pickFurniture('bed-double')
    await send('Move', [1, 1])
    await act(async () => void emitToolKey('R'))
    let ghost = useFurnitureGhost.getState().ghost!
    expect(ghost.rotationDeg).toBe(90)
    // Turned, it lies along the wall: flush with its long side.
    expect(ghost.at.z).toBeCloseTo(0.675, 6)
    await click([2, 1])
    expect(pieces()[0].rotationDeg).toBe(90)
    // Far from the wall the free turn is its own: none yet, then a quarter.
    await send('Move', [1, 3])
    expect(useFurnitureGhost.getState().ghost!.rotationDeg).toBe(0)
    await act(async () => void emitToolKey('R'))
    ghost = useFurnitureGhost.getState().ghost!
    expect(ghost.rotationDeg).toBe(90)
    expect(ghost.at.x).toBeCloseTo(1, 6)
    expect(ghost.at.z).toBeCloseTo(3, 6)
  })

  it('the ghost of a tree is the tree the click places, and the next ghost is another (SPEC v52 rule 7)', async () => {
    pickFurniture('tree')
    act(() => pickPlantShape('tree', 'conifer'))
    await send('Move', [1, 3])
    const ghost = useFurnitureGhost.getState().ghost!
    expect(ghost.shape).toBe('conifer')
    await click([1, 3])
    expect(pieces()).toEqual([ghost])
    await send('Move', [4, 3])
    const next = useFurnitureGhost.getState().ghost!
    expect(plantSeed(next)).not.toBe(plantSeed(ghost))
    await click([4, 3])
    expect(pieces()).toEqual([ghost, next])
  })

  it('of a sort that was made deeper by hand the next stands with that back at the wall, not in it (SPEC v57 rule 9)', async () => {
    await load(docWith({ w: [-5, 0, 5, 0] }))
    const stand = async () => {
      pickFurniture('wardrobe')
      await send('Move', [0, 0.5])
      const { at, depth } = useFurnitureGhost.getState().ghost!
      return { depth, back: at.z - depth / 2 }
    }
    const first = await stand()
    useFurnitureTool.setState({ used: { wardrobe: { depth: first.depth + 0.3 } } })
    await send('Move', [0, 1.5])
    const next = await stand()
    expect(next.depth).toBeCloseTo(first.depth + 0.3, 9)
    expect(next.back).toBeCloseTo(first.back, 6)
  })

  it('one just placed is in the way of no other on another storey', async () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    await load(doc)
    pickFurniture('wc')
    // Straight under the eye, so that it is the same place upstairs.
    await click([0, 0])
    await click([0, 0])
    expect(pieces()).toHaveLength(1)
    await act(async () => useUI.setState({ activeLevelId: 'up' }))
    await click([0, 0])
    expect(pieces().map(({ levelId }) => levelId)).toEqual(['ground', 'up'])
  })

  it('no ghost once the kind is put down', async () => {
    pickFurniture('wc')
    await send('Move', [1, 1])
    expect(useFurnitureGhost.getState().ghost).not.toBeNull()
    await act(async () => pickFurniture(null))
    expect(useFurnitureGhost.getState().ghost).toBeNull()
    expect(meshes().filter((mesh) => !(mesh.geometry instanceof THREE.PlaneGeometry))).toEqual([])
  })
})
