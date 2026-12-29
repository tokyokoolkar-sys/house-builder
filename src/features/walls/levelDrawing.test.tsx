// Walls on storeys: where they are drawn, which ones answer the pointer, and where the tools work.
import { BoxGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3, type Object3D } from 'three'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS, WALL_CUT_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { heldNumbers } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { useCutStore } from './cutStore'
import { LABEL_LIFT } from './label'
import { docWith } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig, type World } from './testRig'
import { useWallPointer } from './wallPointer'
import { WallsLayer } from './WallsLayer'

// There is no DOM for the length label; an empty object stands where it would.
vi.mock('@react-three/drei', async () => {
  const { createElement } = await import('react')
  return {
    Html: ({ position }: { position: [number, number, number] }) =>
      createElement('object3D', { name: 'label', position }),
  }
})

const GROUND_HEIGHT = 2.5
const UPPER_HEIGHT = 2.7
/** level 1's floor: the ground's wall height plus the 0.2 m slab on its wall tops */
const UPPER_BASE = GROUND_HEIGHT + 0.2

/** A 2.5 m ground with wall `g`, and a 2.7 m level 'l1' with wall `u`, 3 m to the south. */
function twoStoreys(): HouseDoc {
  const doc = docWith({ g: [-4, -3, 4, -3], u: [-4, 3, 4, 3] })
  doc.levels = [
    { id: 'ground', height: GROUND_HEIGHT },
    { id: 'l1', height: UPPER_HEIGHT },
  ]
  doc.walls.u.levelId = 'l1'
  return doc
}

let rig: Rig

async function open(activeLevelId: string, tool: ToolId = 'select', extra?: React.ReactNode) {
  useHouse.getState().load(twoStoreys())
  useUI.getState().setTool(tool)
  useUI.setState({ activeLevelId })
  rig = await mountScene(
    <>
      <WallsLayer />
      {extra}
    </>,
  )
}

/** The painted wall meshes: those with one material per face. */
const walls = () => rig.find(isMesh).filter((m) => Array.isArray(m.material))
const boxesAt = (z: number) => walls().map(worldBox).filter((box) => Math.abs((box.min.z + box.max.z) / 2 - z) < 0.2)
const named = (name: string) => rig.find((o): o is Object3D => o.name === name)
const labelHeight = () => named('label')[0].getWorldPosition(new Vector3()).y

const ground = { onClick: vi.fn() }
const spy = { height: 0, handlers: { current: ground }, point: { current: null } }

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({ tool: 'select', editing: false, selection: null, cutaway: 'up', toasts: [], activeLevelId: 'ground' })
  useCutStore.setState({ cut: new Set() })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('where walls are drawn', () => {
  it('does not draw walls above the active level', async () => {
    await open('ground')
    expect(walls()).toHaveLength(1)
    expect(boxesAt(3)).toHaveLength(0)
    await act(async () => useUI.getState().setActiveLevel('l1'))
    // The upper wall, and the strip of slab it stands on with no room under it.
    expect(walls()).toHaveLength(3)
  })

  it("stands each wall on its level's base, at its level's height", async () => {
    await open('l1')
    // The tallest: under it stands the slab strip, from the wall top below to UPPER_BASE.
    const [upper, strip] = boxesAt(3).sort((p, q) => q.max.y - p.max.y)
    expect(strip.min.y).toBeCloseTo(UPPER_BASE - SLAB_THICKNESS)
    expect(strip.max.y).toBeCloseTo(UPPER_BASE)
    expect(upper.min.y).toBeCloseTo(UPPER_BASE)
    expect(upper.max.y).toBeCloseTo(UPPER_BASE + UPPER_HEIGHT)
    const [lower] = boxesAt(-3)
    expect(lower.min.y).toBeCloseTo(0)
    expect(lower.max.y).toBeCloseTo(GROUND_HEIGHT)
  })

  it('keeps the walls below full height under Down, cutting the active level only', async () => {
    await open('l1')
    await act(async () => useUI.getState().setCutaway('down'))
    expect(boxesAt(3)[0].max.y).toBeCloseTo(UPPER_BASE + WALL_CUT_HEIGHT)
    expect(boxesAt(-3)[0].max.y).toBeCloseTo(GROUND_HEIGHT)
  })

  it('judges the camera cutaway on active-level walls only', async () => {
    await open('l1')
    // Upstairs: u to the south and v to the north. Downstairs: g far to the south, which
    // would drag the centre of the house onto u if it counted.
    const doc = twoStoreys()
    doc.walls.v = { ...doc.walls.u, id: 'v', a: { x: -4, z: -3 }, b: { x: 4, z: -3 } }
    doc.walls.g = { ...doc.walls.g, a: { x: -4, z: 9 }, b: { x: 4, z: 9 } }
    await act(async () => useHouse.getState().load(doc))
    await act(async () => useUI.getState().setActiveLevel('l1'))
    rig.camera().position.set(0, 8, 10)
    await rig.frame()
    expect([...useCutStore.getState().cut]).toEqual(['u'])
  })
})

describe('walls below the active level', () => {
  const onLower: World = [1, GROUND_HEIGHT, -3]
  const onUpper: World = [1, UPPER_BASE + UPPER_HEIGHT, 3]

  it("answer the select tool as the active level's walls do", async () => {
    await open('l1')
    groundSubscribers.add(spy)
    await rig.click(onLower)
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'g' })
    await rig.click(onUpper)
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'u' })
    expect(ground.onClick).not.toHaveBeenCalled()
  })

  it('keep answering the select tool as the level changes over them and back', async () => {
    await open('ground')
    groundSubscribers.add(spy)
    const onGround: World = [1, GROUND_HEIGHT, -3]
    await rig.click(onGround)
    expect(useUI.getState().selection?.id).toBe('g')
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await rig.click(onGround)
    expect(useUI.getState().selection?.id).toBe('g')
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await rig.click(onGround)
    expect(useUI.getState().selection?.id).toBe('g')
    expect(ground.onClick).not.toHaveBeenCalled()
  })

  it('cannot be hit by any ray under a building tool, and can again under select', async () => {
    await open('l1', 'wall')
    const hits = walls().filter((mesh) => mesh.raycast !== Mesh.prototype.raycast)
    expect(hits).toHaveLength(1)
    await act(async () => useUI.getState().setTool('select'))
    expect(walls().every((mesh) => mesh.raycast === Mesh.prototype.raycast)).toBe(true)
    await act(async () => useUI.getState().setTool('wall'))
    await act(async () => useUI.getState().setActiveLevel('ground'))
    expect(walls().every((mesh) => mesh.raycast === Mesh.prototype.raycast)).toBe(true)
  })

  it('take the brush, as they take select', async () => {
    await open('l1', 'paint')
    expect(walls().every((mesh) => mesh.raycast === Mesh.prototype.raycast)).toBe(true)
  })

  it('report to the opening tool, from their own floor, but not to a tool of the active level (SPEC v44 E1)', async () => {
    const own = { onMove: vi.fn(), onClick: vi.fn() }
    const any = { onMove: vi.fn(), onClick: vi.fn() }
    function Listener() {
      useWallPointer(true, own)
      useWallPointer(true, any, { anyLevel: true })
      return null
    }
    await open('l1', 'opening', <Listener />)
    await rig.send('Move', onLower)
    await rig.click(onLower)
    // The active level's tools (the Shape tool) hear only that the pointer is on none of their walls.
    expect(own.onMove.mock.calls.every(([hit]) => hit === null)).toBe(true)
    expect(own.onClick).not.toHaveBeenCalled()
    expect(any.onMove.mock.lastCall![0]).toMatchObject({ wallId: 'g' })
    expect(any.onClick).toHaveBeenCalledOnce()
    // Heights come back measured from the wall's own level's floor.
    expect(any.onClick.mock.lastCall![0]).toMatchObject({ wallId: 'g', y: expect.closeTo(GROUND_HEIGHT) })
    await rig.click(onUpper)
    expect(own.onClick).toHaveBeenCalledOnce()
    expect(own.onClick.mock.lastCall![0].y).toBeCloseTo(UPPER_HEIGHT)
    expect(any.onClick.mock.lastCall![0].y).toBeCloseTo(UPPER_HEIGHT)
  })

  it("take no tint when selected, and show the bend handle on the wall's own top", async () => {
    await open('l1')
    await act(async () => useUI.setState({ selection: { kind: 'wall', id: 'g' }, editing: true }))
    const glows = walls().flatMap((m) => (m.material as MeshStandardMaterial[]).map((one) => one.emissiveIntensity > 0))
    expect(glows).not.toContain(true)
    const [handle] = named('bend-handle')
    expect(handle.position.y).toBeCloseTo(GROUND_HEIGHT)
  })
})

describe('the bend handle upstairs', () => {
  const top = UPPER_BASE + UPPER_HEIGHT

  it("sits at the wall's top above its level, and bends on that plane", async () => {
    await open('l1')
    await act(async () => useUI.setState({ selection: { kind: 'wall', id: 'u' }, editing: true }))
    const [handle] = named('bend-handle')
    expect(handle.position.toArray()).toEqual([0, top, 3])
    await rig.send('Down', [0, top, 3], 1)
    await rig.send('Move', [0, top, 1], 1)
    // The preview stands on the level too.
    const preview = rig
      .find(isMesh)
      .filter((m) => Array.isArray(m.material) && m.material[0] instanceof MeshBasicMaterial)
    expect(Math.min(...preview.map((m) => worldBox(m).min.y))).toBeCloseTo(UPPER_BASE)
    expect(heldNumbers()).toEqual(['Bend 2.00 m · 9.27 m long'])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(useHouse.getState().doc.walls.u.bulge).toBe(2)
  })

  it('bends nothing, and keeps the redo, when an undo lands while it is held', async () => {
    await open('l1')
    await act(async () => useHouse.getState().commit('Paint 1 part', (draft) => void (draft.walls.g.finish.left = { kind: 'plaster', color: 'sand' })))
    await act(async () => useUI.setState({ selection: { kind: 'wall', id: 'u' }, editing: true }))
    await rig.send('Down', [0, top, 3], 1)
    await rig.send('Move', [0, top, 1], 1)
    await act(async () => useHouse.getState().undo())
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(useHouse.getState().doc.walls.u.bulge).toBe(0)
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Paint 1 part'])
  })
})

describe('drawing upstairs', () => {
  const base = UPPER_BASE
  const drawn = () => Object.values(useHouse.getState().doc.walls).filter((w) => !['g', 'u'].includes(w.id))

  it("reads the pointer on the level's floor and adds the wall to that level", async () => {
    await open('l1', 'wall')
    // Not about snapping: this rig's reach is 3.6 m (12 px at 0.3 m a pixel), so the ground wall's guide 3 m off,
    // which catches upstairs since v42 S3, would take the point. objectSnap.test.ts covers that catch.
    useUI.setState({ objectSnap: false })
    await rig.send('Down', [-8, base, -6], 1)
    await rig.send('Move', [8, base, -6], 1)
    await rig.send('Up', [8, base, -6])
    useUI.setState({ objectSnap: true })
    expect(drawn().map((w) => [w.levelId, w.a, w.b])).toEqual([['l1', { x: -8, z: -6 }, { x: 8, z: -6 }]])
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Draw wall'])
  })

  it('draws a wall right above a ground wall, leaving that one alone', async () => {
    await open('l1', 'wall')
    await rig.send('Down', [-4, base, -3], 1)
    await rig.send('Move', [4, base, -3], 1)
    await rig.send('Up', [4, base, -3])
    expect(drawn().map((w) => w.levelId)).toEqual(['l1'])
    expect(useHouse.getState().doc.walls.g).toEqual(twoStoreys().walls.g)
  })

  it('shows the ghost, its label and the marker on the level, at its height', async () => {
    await open('l1', 'wall')
    await rig.send('Move', [2, base, 0])
    await rig.frame()
    const [marker] = rig.find(isMesh).filter((m) => m.geometry instanceof SphereGeometry)
    expect(marker.position.y).toBeGreaterThan(base)
    expect(marker.position.y).toBeLessThan(base + 0.2)

    await rig.send('Down', [-2, base, 0], 1)
    await rig.send('Move', [2, base, 0], 1)
    const ghost = rig.find(isMesh).filter((m) => m.material instanceof MeshBasicMaterial && m.geometry instanceof BoxGeometry)
    const box = worldBox(ghost[0])
    expect((box.min.y + box.max.y) / 2).toBeCloseTo(base + UPPER_HEIGHT / 2)
    expect(box.max.y - box.min.y).toBeCloseTo(UPPER_HEIGHT, 1)
    expect(labelHeight()).toBeCloseTo(base + UPPER_HEIGHT + LABEL_LIFT)
  })

  it('drops a drag when the level changes under it', async () => {
    await open('l1', 'wall')
    await rig.send('Down', [-2, base, 0], 1)
    await rig.send('Move', [2, base, 0], 1)
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await rig.send('Up', [2, 0, 0])
    expect(drawn()).toEqual([])
  })
})
