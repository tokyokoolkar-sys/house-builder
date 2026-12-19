// Floors on storeys: ground floors as before, slabs upstairs, stair holes, and the floor tool per level.
import { act } from 'react'
import { Mesh, MeshStandardMaterial, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { AUTO_FLOOR_Y, FLOOR_Y, SLAB_THICKNESS, PALETTE_HEX } from '../../core/constants'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FloorFinishKind, HouseDoc, ToolId, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'

// The floor tool's length labels are DOM; these tests have none.
vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))
import { floorMaterial } from './materials'
import { wallSnapTargets } from './shape'
import { SLAB_PROUD } from './slab'

// There is no canvas to paint the textures on here.
vi.mock('./textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

/** the ground's wall height; level 1's floor stands a slab higher (BASE) */
const GROUND_HEIGHT = 2.5
const BASE = GROUND_HEIGHT + SLAB_THICKNESS
const ROOM: [number, number][] = [
  [-4, -4],
  [4, -4],
  [4, 4],
  [-4, 4],
]

const room = (levelId: string): Wall[] =>
  ROOM.map(([x, z], i) => {
    const [x2, z2] = ROOM[(i + 1) % 4]
    return {
      id: `${levelId}${i}`,
      levelId,
      a: { x, z },
      b: { x: x2, z: z2 },
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    }
  })

/** A 2.5 m ground and a level above, each with the same 8 × 8 room. */
function twoStoreys(): HouseDoc {
  const doc = docWith({})
  doc.levels = [
    { id: 'ground', height: GROUND_HEIGHT },
    { id: 'l1', height: 3 },
  ]
  for (const wall of [...room('ground'), ...room('l1')]) doc.walls[wall.id] = wall
  return doc
}

const drawnFloor = (id: string, levelId: string, kind: FloorFinishKind, x1: number, x2: number) => ({
  id,
  levelId,
  finish: DEFAULT_FINISH.floor(kind),
  height: 0,
  sideFinish: { kind: 'plaster', color: 'chalk' } as const,
  nodes: [
    { x: x1, z: -1 },
    { x: x2, z: -1 },
    { x: x2, z: 1 },
    { x: x1, z: 1 },
  ],
})

let rig: Rig

async function open(activeLevelId: string, doc = twoStoreys(), tool: ToolId = 'select') {
  useHouse.getState().load(doc)
  useUI.getState().setTool(tool)
  useUI.setState({ activeLevelId })
  rig = await mountScene(<FloorsLayer />)
}

/** Slabs are the meshes with a material for the top and one for the rest. */
const slabs = () => rig.find(isMesh).filter((m) => Array.isArray(m.material))
/** Flat floors have the one material. */
const flats = () => rig.find(isMesh).filter((m) => m.material instanceof MeshStandardMaterial)
const topOf = (mesh: Mesh) => (mesh.material as MeshStandardMaterial[])[0]

/** The area of the slab's upward faces. */
function topArea(mesh: Mesh): number {
  const p = mesh.geometry.getAttribute('position')
  let area = 0
  for (let i = mesh.geometry.groups[0].start; i < mesh.geometry.groups[0].count; i += 3) {
    area +=
      ((p.getZ(i + 1) - p.getZ(i)) * (p.getX(i + 2) - p.getX(i)) -
        (p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i))) /
      2
  }
  return area
}

const ground = { onClick: vi.fn() }
const spy = {
  height: 0,
  handlers: { current: ground },
  point: { current: null },
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({
    tool: 'select',
    editing: false,
    selection: null,
    hoveredNode: null,
    toasts: [],
    activeLevelId: 'ground',
    floorMaterial: 'tile',
  })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('automatic floors per level', () => {
  it('keeps the ground rooms as flat oak floors, and draws nothing above the active level', async () => {
    await open('ground')
    expect(slabs()).toHaveLength(0)
    expect(flats()).toHaveLength(1)
    expect(flats()[0].material).toBe(floorMaterial(DEFAULT_FINISH.floor('oak')))
    const box = worldBox(flats()[0])
    expect([box.min.y, box.max.y]).toEqual([expect.closeTo(AUTO_FLOOR_Y), expect.closeTo(AUTO_FLOOR_Y)])
    expect(box.max.x).toBeCloseTo(4)
  })

  it('gives an upper room a slab hanging from its base, out to the outer wall faces', async () => {
    await open('l1')
    const [slab] = slabs()
    const box = worldBox(slab)
    expect(box.min.y).toBeCloseTo(BASE - SLAB_THICKNESS)
    expect(box.max.y).toBeCloseTo(BASE + AUTO_FLOOR_Y)
    expect(box.max.x).toBeCloseTo(4 + 0.075 + SLAB_PROUD, 4)
    expect(box.min.z).toBeCloseTo(-4 - 0.075 - SLAB_PROUD, 4)
    expect(topOf(slab)).toBe(floorMaterial(DEFAULT_FINISH.floor('oak')))
    const [, chalk] = slab.material as MeshStandardMaterial[]
    expect(`#${chalk.color.getHexString()}`).toBe(PALETTE_HEX.chalk)
    expect([slab.castShadow, slab.receiveShadow]).toEqual([true, true])
  })

  it('cuts a stair of the level below out of the slab, and follows the stair', async () => {
    await open('l1')
    const whole = topArea(slabs()[0])
    await act(async () =>
      useHouse.getState().commit('Place stair', (draft) => {
        draft.stairs.s = {
          id: 's',
          levelId: 'ground',
          at: { x: -3, z: 0 },
          dir: 0,
          width: 1,
          finish: { kind: 'wood', color: '#be9060' },
        }
      }),
    )
    // 2.5 m of wall and the 0.2 m slab rise 2.7 m in 15 steps: 14 treads of 0.28 m.
    expect(whole - topArea(slabs()[0])).toBeCloseTo(14 * 0.28, 3)
    await act(async () => useHouse.getState().commit('Edit stair', (draft) => void (draft.stairs.s.width = 1.2)))
    expect(whole - topArea(slabs()[0])).toBeCloseTo(14 * 0.28 * 1.2, 3)
    await act(async () => useHouse.getState().undo())
    await act(async () => useHouse.getState().undo())
    expect(topArea(slabs()[0])).toBeCloseTo(whole, 3)
  })
})

describe('drawn floors per level', () => {
  // In edit mode, where a selected floor shows its points (SPEC v9 Q7).
  beforeEach(() => useUI.setState({ editing: true, objectSnap: false }))
  afterEach(() => useUI.setState({ objectSnap: true }))

  function furnished(): HouseDoc {
    const doc = twoStoreys()
    doc.floors.g = drawnFloor('g', 'ground', 'stone', -3, -1)
    // Reaches past the east wall: a balcony.
    doc.floors.u = drawnFloor('u', 'l1', 'tile', 3, 6)
    return doc
  }
  const stone = () => flats().filter((m) => m.material === floorMaterial(DEFAULT_FINISH.floor('stone')))
  const tile = () => slabs().filter((m) => topOf(m) === floorMaterial(DEFAULT_FINISH.floor('tile')))

  it('leaves a ground floor flat at its height', async () => {
    await open('ground', furnished())
    expect(worldBox(stone()[0]).max.y).toBeCloseTo(FLOOR_Y)
    expect(tile()).toHaveLength(0)
  })

  it('makes an upper floor a slab in its material, past the walls, over the automatic one', async () => {
    await open('l1', furnished())
    // v42 (SPEC v42 rule F3): it covers part of the room, so it is a pad on the room's slab and a slab of its own past it.
    const [pad, body] = tile()
    expect([worldBox(pad).min.y, worldBox(pad).max.y]).toEqual([expect.closeTo(BASE), expect.closeTo(BASE + FLOOR_Y)])
    expect([worldBox(body).min.y, worldBox(body).max.y]).toEqual([expect.closeTo(BASE - SLAB_THICKNESS), expect.closeTo(BASE)])
    // Its groups are the top (hidden under the pad) and the edge with the underside: the slab edge is painted there.
    expect(body.userData.pick).toMatchObject({ parts: [null, 'slabEdge'] })
    expect(pad.userData.pick).toMatchObject({ parts: ['top', 'slabEdge'] })
    const box = worldBox(pad).union(worldBox(body))
    expect(box.max.x).toBeCloseTo(6)
    const auto = slabs().find((m) => topOf(m) === floorMaterial(DEFAULT_FINISH.floor('oak')))!
    expect(box.max.y).toBeGreaterThan(worldBox(auto).max.y)
  })

  it('cuts a stair out of a drawn slab too', async () => {
    const doc = furnished()
    doc.stairs.s = {
      id: 's',
      levelId: 'ground',
      at: { x: 4, z: 0 },
      dir: 0,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    await open('l1', doc)
    // The 3 × 2 slab loses the part of the stair from x = 4 to 6, 1 m wide.
    expect(topArea(tile()[0])).toBeCloseTo(6 - 2, 3)
  })

  /** No walls on l1, so no slab of l1 covers the ground floor. */
  function openAbove(): HouseDoc {
    const doc = furnished()
    for (const wall of Object.values(doc.walls)) if (wall.levelId === 'l1') delete doc.walls[wall.id]
    return doc
  }

  it('lets the select tool pick a lower floor, with its handles on its own level; other tools pass through', async () => {
    await open('l1', openAbove())
    groundSubscribers.add(spy)
    expect(stone()).toHaveLength(1)
    expect(stone()[0].raycast).toBe(Mesh.prototype.raycast)
    await rig.click([-2, FLOOR_Y, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'g' })
    expect(ground.onClick).not.toHaveBeenCalled()
    const handles = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')
    expect(handles.length).toBeGreaterThan(0)
    for (const handle of handles) expect(handle.getWorldPosition(handle.position.clone()).y).toBeLessThan(BASE)
    await act(async () => useUI.getState().setTool('floor'))
    expect(stone()[0].raycast).not.toBe(Mesh.prototype.raycast)
  })

  it('selects the ground room where no drawn floor lies over it, and only under the select tool', async () => {
    await open('ground', furnished())
    await rig.click([2, AUTO_FLOOR_Y, 2])
    expect(useUI.getState().selection).toMatchObject({
      kind: 'room',
      levelId: 'ground',
      at: { x: expect.closeTo(2), z: expect.closeTo(2) },
    })
    await act(async () => useUI.getState().setTool('floor'))
    await rig.click([2, AUTO_FLOOR_Y, 2])
    expect(useUI.getState().selection).toBeNull()
  })

  it('picks the room slab of the level above when it covers a lower floor: the nearer wins', async () => {
    await open('l1', furnished())
    await rig.click([-2, FLOOR_Y, 0])
    expect(useUI.getState().selection).toMatchObject({ kind: 'room', levelId: 'l1' })
  })

  it('keeps answering the select tool as the level changes over it and back', async () => {
    await open('ground', openAbove())
    groundSubscribers.add(spy)
    const onFloor: [number, number, number] = [-2, FLOOR_Y, 0]
    await rig.click(onFloor)
    expect(useUI.getState().selection?.id).toBe('g')
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await rig.click(onFloor)
    expect(useUI.getState().selection?.id).toBe('g')
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await rig.click(onFloor)
    expect(useUI.getState().selection?.id).toBe('g')
    expect(ground.onClick).not.toHaveBeenCalled()
  })

  it('abandons a node drag when the level changes under it', async () => {
    await open('l1', furnished())
    await rig.click([5, BASE + FLOOR_Y, 0])
    const handle = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')[2]
    await rig.send('Down', handle.getWorldPosition(handle.position.clone()).toArray(), 1)
    await rig.send('Move', [7, BASE, 3], 1)
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await act(async () => void window.dispatchEvent(new Event('pointerup')))
    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('abandons a node drag when an undo lands under it, and keeps the redo', async () => {
    const doc = furnished()
    await open('l1', doc)
    // The u floor's node 0 moved first, as its own undo step.
    await act(async () => useHouse.getState().commit('Move floor point', (draft) => void (draft.floors.u.nodes[0] = { x: 2.5, z: -1 })))
    await rig.click([5, BASE + FLOOR_Y, 0])
    const handle = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')[2]
    await rig.send('Down', handle.getWorldPosition(handle.position.clone()).toArray(), 1)
    await rig.send('Move', [7, BASE, 3], 1)
    await act(async () => useHouse.getState().undo())
    await act(async () => void window.dispatchEvent(new Event('pointerup')))
    expect(useHouse.getState().doc.floors.u.nodes).toEqual(doc.floors.u.nodes)
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Move floor point'])
  })

  it('shows no points out of edit mode', async () => {
    await open('l1', furnished())
    await act(async () => useUI.getState().setEditing(false))
    await rig.click([5, BASE + FLOOR_Y, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'u' })
    expect(rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')).toHaveLength(0)
    await act(async () => useUI.getState().setEditing(true))
    expect(rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')).toHaveLength(4)
  })

  it('gives a point drag up on Escape and stays in edit mode', async () => {
    await open('l1', furnished())
    await rig.click([5, BASE + FLOOR_Y, 0])
    const handle = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')[2]
    await rig.send('Down', handle.getWorldPosition(handle.position.clone()).toArray(), 1)
    await rig.send('Move', [7, BASE, 3], 1)
    await act(async () =>
      handleKeyDown({ key: 'Escape', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} }),
    )
    await act(async () => void window.dispatchEvent(new Event('pointerup')))
    expect(useHouse.getState().past).toHaveLength(0)
    expect(useUI.getState().editing).toBe(true)
  })

  it('selects an upper floor on its own level, with handles standing on it', async () => {
    await open('l1', furnished())
    await rig.click([5, BASE + FLOOR_Y, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'u' })
    const handles = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')
    expect(handles).toHaveLength(4)
    for (const handle of handles) {
      const { y } = handle.getWorldPosition(handle.position.clone())
      expect(y).toBeGreaterThan(BASE + FLOOR_Y)
      expect(y).toBeLessThan(BASE + 0.1)
    }
  })

  it("drags a node on the level's own plane, snapping to that level's walls only", async () => {
    const doc = furnished()
    doc.walls.low = {
      ...doc.walls.ground0,
      id: 'low',
      a: { x: 6.2, z: 1.8 },
      b: { x: 6.2, z: 5 },
    }
    await open('l1', doc)
    await rig.click([5, BASE + FLOOR_Y, 0])
    const handle = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')[2]
    const from = handle.getWorldPosition(handle.position.clone()).toArray()
    await rig.send('Down', from, 1)
    await rig.send('Move', [6.1, BASE, 1.9], 1)
    await act(async () => void window.dispatchEvent(new Event('pointerup')))
    // The grid, not the ground wall's end at (6.2, 1.8).
    expect(useHouse.getState().doc.floors.u.nodes[2]).toEqual({ x: 6, z: 2 })
  })
})

describe('the floor tool upstairs', () => {
  beforeEach(() => useUI.setState({ objectSnap: false }))
  afterEach(() => useUI.setState({ objectSnap: true }))
  const added = () => Object.values(useHouse.getState().doc.floors)

  it("places nodes on the level's floor and adds the floor to that level", async () => {
    await open('l1', twoStoreys(), 'floor')
    for (const [x, z] of [
      [-8, -6],
      [8, -6],
      [8, 6],
    ])
      await rig.click([x, BASE, z])
    const dots = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry')
    expect(dots.length).toBeGreaterThanOrEqual(3)
    for (const dot of dots) expect(dot.getWorldPosition(dot.position.clone()).y).toBeCloseTo(BASE + FLOOR_Y + 0.01)
    await act(async () => void emitToolKey('Enter'))
    expect(added()).toMatchObject([
      {
        levelId: 'l1',
        finish: { kind: 'tile', color: '#e8dcc6' },
        nodes: [
          { x: -8, z: -6 },
          { x: 8, z: -6 },
          { x: 8, z: 6 },
        ],
      },
    ])
  })

  it('drops a half-drawn floor when the level changes', async () => {
    await open('l1', twoStoreys(), 'floor')
    await rig.click([-8, BASE, -6])
    await rig.click([8, BASE, -6])
    await rig.click([8, BASE, 6])
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await act(async () => void emitToolKey('Enter'))
    expect(added()).toEqual([])
  })
})

describe('wallSnapTargets', () => {
  it('offers only the ends of the walls on one level', () => {
    const doc = twoStoreys()
    doc.walls.l10 = { ...doc.walls.l10, a: { x: 7, z: 7 } }
    expect(wallSnapTargets(doc, 'l1')).toContainEqual({ x: 7, z: 7 })
    expect(wallSnapTargets(doc, 'ground')).not.toContainEqual({ x: 7, z: 7 })
    expect(wallSnapTargets(doc, 'l1')).toHaveLength(8)
  })
})
