// Rays at the real layers: every paintable face answers with its part, and an object's meshes are found.
import { act } from 'react'
import { Mesh, Raycaster, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OPENING_PRESETS, SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { ColumnsLayer } from '../../features/columns/ColumnsLayer'
import { FloorsLayer } from '../../features/floors/FloorsLayer'
import { RoofsLayer } from '../../features/roofs/RoofsLayer'
import { OpeningsLayer } from '../../features/openings/OpeningsLayer'
import { docWith } from '../../features/walls/testDocs'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { WallsLayer } from '../../features/walls/WallsLayer'
import { groundSubscribers } from '../groundPointer'
import { HoverTracker } from './HoverTracker'
import { useHover } from './hoverStore'
import { meshesOf, partGeometry, pickHit } from './pickMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

/** A 4 x 4 m room; its south wall has a window, its north wall a lower band on the outer side; one curved wall apart. */
function house(): HouseDoc {
  const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2], c: [-4, 6, 4, 6] })
  doc.walls.c.bulge = 1
  doc.walls.n.band = { left: { height: 1, finish: { kind: 'brick', color: 'clay' } } }
  doc.openings.x = {
    id: 'x',
    wallId: 's',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: 'chalk' },
    leaf: { kind: 'wood', color: 'sand' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  return doc
}

let rig: Rig

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(house())
  useUI.setState({ tool: 'paint', selection: null, cutaway: 'up', activeLevelId: 'ground' })
  rig = await mountScene(
    <>
      <WallsLayer />
      <OpeningsLayer />
      <FloorsLayer />
      <HoverTracker />
    </>,
  )
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

const scene = () => {
  let top = rig.find((o): o is Mesh => o instanceof Mesh)[0].parent!
  while (top.parent) top = top.parent
  return top
}

/** What a ray from `from` toward `to` hits first. */
function ray(from: [number, number, number], to: [number, number, number]) {
  const origin = new Vector3(...from)
  const raycaster = new Raycaster(origin, new Vector3(...to).sub(origin).normalize())
  raycaster.camera = rig.camera()
  return pickHit(raycaster, scene())
}

describe('what a ray hits', () => {
  it('names the side of a straight wall, and its lower band', () => {
    // Wall n runs toward +x, so its left (side A) faces -z.
    expect(ray([0, 2, -6], [0, 2, -2])?.part).toBe('sideA')
    expect(ray([0, 0.5, -6], [0, 0.5, -2])?.part).toBe('bandA')
    expect(ray([0, 2, 0], [0, 2, -2])?.part).toBe('sideB')
  })

  it('names the sides of a curved wall even when both wear what its ends do', () => {
    const outer = ray([0, 1, 3], [0, 1, 5])
    const inner = ray([0, 1, 10], [0, 1, 5])
    expect([outer?.part, inner?.part].sort()).toEqual(['sideA', 'sideB'])
  })

  it('v42 (SPEC v42 P3): names the top of a wall', () => {
    const hit = ray([0, 8, -2], [0, WALL_HEIGHT, -2])
    expect(hit?.tag).toMatchObject({ selection: { kind: 'wall', id: 'n' } })
    expect(hit?.part).toBe('top')
  })

  it("names a window's frame", () => {
    const { sill } = OPENING_PRESETS.windowSmall
    expect(ray([0, sill + 0.01, 4], [0, sill + 0.01, 2])?.part).toBe('frame')
  })

  it("names a room's floor", () => {
    const hit = ray([0, 8, 0], [0, 0, 0])
    expect(hit?.part).toBe('floor')
    expect(hit?.tag).toMatchObject({ room: { levelId: 'ground' } })
  })
})

describe('what a ray hits on other objects', () => {
  const rect = (x0: number, z0: number, x1: number, z1: number) => [
    { x: x0, z: z0 },
    { x: x1, z: z0 },
    { x: x1, z: z1 },
    { x: x0, z: z1 },
  ]
  /** Beside the room: a flat roof, a gable, a platform and a column; above it, the room of a second level. */
  async function open() {
    const doc = house()
    const roof = {
      levelId: 'ground',
      bulges: [0, 0, 0, 0],
      pitchDeg: 30,
      pitchDegB: 30,
      ridgeAlongFirstEdge: true,
      overhangs: [0, 0, 0, 0],
      baseOffset: 0,
      slabThickness: 0.3,
      slopes: { kind: 'membrane', color: '#b9ab97' },
      ends: { kind: 'plaster', color: 'chalk' },
    } as const
    doc.roofs.flat = { ...structuredClone(roof), id: 'flat', style: 'flat', nodes: rect(10, 0, 14, 4) } as never
    doc.roofs.gable = { ...structuredClone(roof), id: 'gable', style: 'gable', nodes: rect(20, 0, 24, 4) } as never
    doc.floors.p = {
      id: 'p',
      levelId: 'ground',
      nodes: rect(30, 0, 34, 4),
      finish: { kind: 'oak', color: 'sand' },
      height: 0.6,
      sideFinish: { kind: 'plaster', color: 'chalk' },
    }
    doc.columns.k = { id: 'k', levelId: 'ground', at: { x: 40, z: 0 }, section: 'square', width: 0.4, height: 2, finish: { kind: 'metal', color: 'ink' } }
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    for (const id of ['n', 'e', 's', 'w']) doc.walls[`up-${id}`] = { ...structuredClone(doc.walls[id]), id: `up-${id}`, levelId: 'up' }
    await rig.unmount()
    useHouse.getState().load(doc)
    useUI.setState({ activeLevelId: 'up' })
    rig = await mountScene(
      <>
        <FloorsLayer />
        <RoofsLayer />
        <ColumnsLayer />
      </>,
    )
  }

  it("names a flat roof's top and edge, and a gable's slopes and end", async () => {
    await open()
    expect(ray([12, 12, 2], [12, 0, 2])?.part).toBe('slopes')
    expect(ray([8, WALL_HEIGHT + 0.15, 2], [12, WALL_HEIGHT + 0.15, 2])?.part).toBe('ends')
    expect(ray([21, 12, 2], [21, 0, 2])?.part).toBe('slopes')
    // The ridge runs along x (the first edge), so the end walls face ±x.
    expect(ray([17, WALL_HEIGHT + 0.2, 2], [22, WALL_HEIGHT + 0.2, 2])?.part).toBe('ends')
  })

  it("names a platform's top and sides, and a column's body", async () => {
    await open()
    expect(ray([32, 6, 2], [32, 0, 2])?.part).toBe('top')
    expect(ray([28, 0.3, 2], [32, 0.3, 2])?.part).toBe('sides')
    expect(ray([40, 1, 5], [40, 1, 0])?.part).toBe('body')
  })

  it("names an upper room's floor, and its slab's edge as the slab edge", async () => {
    await open()
    const top = WALL_HEIGHT + SLAB_THICKNESS
    expect(ray([0, top + 5, 0], [0, top, 0])).toMatchObject({ part: 'floor', tag: { room: { levelId: 'up' } } })
    const edge = ray([8, top - 0.1, 0], [0, top - 0.1, 0])
    expect(edge?.tag).toMatchObject({ room: { levelId: 'up' } })
    expect(edge?.part).toBe('slabEdge')
  })
})

describe('hover', () => {
  const hovered = () => useHover.getState().hover?.selection
  // A point on top of wall e, off the middle of the screen.
  const onWall: [number, number, number] = [2, WALL_HEIGHT, 0.5]

  it('is the object under the pointer, under the select and paint tools only', async () => {
    await rig.send('Move', onWall)
    await rig.frame()
    expect(hovered()).toEqual({ kind: 'wall', id: 'e' })
    await act(async () => useUI.getState().setTool('wall'))
    await rig.frame()
    expect(hovered()).toBeUndefined()
  })

  it('is nothing while a button is down, and returns on release', async () => {
    const button = (type: string, buttons: number) => window.dispatchEvent(Object.assign(new Event(type), { buttons }))
    await rig.send('Move', onWall)
    button('pointerdown', 1)
    await rig.frame()
    expect(hovered()).toBeUndefined()
    button('pointerup', 0)
    await rig.frame()
    expect(hovered()).toEqual({ kind: 'wall', id: 'e' })
  })
})

describe("an object's meshes", () => {
  const { doc } = { doc: house() }

  it('are all of one wall and nothing else', () => {
    const meshes = meshesOf(scene(), doc, [{ kind: 'wall', id: 'e' }])
    expect(meshes).toHaveLength(1)
    expect(meshesOf(scene(), doc, [])).toEqual([])
  })

  it("are the selected room's floor alone", () => {
    expect(meshesOf(scene(), doc, [{ kind: 'room', id: 'r', levelId: 'ground', at: { x: 0, z: 0 } }])).toHaveLength(1)
  })

  it('give up just the faces of one part', () => {
    const wall = meshesOf(scene(), doc, [{ kind: 'wall', id: 'e' }])[0]
    // Wall e runs toward +z, so its side A is the face at x = 2 + half a wall.
    const face = partGeometry(wall, 'sideA')!.getAttribute('position')
    for (let i = 0; i < face.count; i++) expect(face.getX(i)).toBeCloseTo(2 + WALL_THICKNESS / 2)
    expect(partGeometry(wall, 'frame')).toBeNull()
  })
})
