import { act } from 'react'
import { Vector3, type BufferGeometry, type Mesh } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { newShape } from '../shapes/shapeRules'
import { useCutState } from '../shapes/cut/cutStore'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { referenceHouses } from '../../dev/referenceHouses'
import { roomsFor } from '../walls/useRooms'
import { FloorsLayer } from './FloorsLayer'
import { pitsInRoom, pitsOf } from './groundPits'
import { pitRim, roomFloorHeights } from './platformGeometry'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig

beforeAll(async () => {
  await loadManifold()
})
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(docWith({}))
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'l1', toasts: [] })
  rig = await mountScene(<FloorsLayer />)
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
async function load(doc: HouseDoc) {
  await act(async () => useHouse.getState().load(doc))
  await settle()
}
const commit = async (mutate: (draft: HouseDoc) => void) => {
  await act(async () => useHouse.getState().commit('Edit', mutate))
  await settle()
}

const ROOM: Record<string, [number, number, number, number]> = { n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] }

/** A 4 × 4 room on the ground and the same on level 1, whose floor is at 3.2 on 0.2 m of slab (3 to 3.2). */
function twoStoreys(): HouseDoc {
  const doc = docWith(ROOM)
  doc.levels.push({ id: 'l1', height: 3 })
  for (const wall of Object.values(doc.walls)) doc.walls[`up-${wall.id}`] = { ...structuredClone(wall), id: `up-${wall.id}`, levelId: 'l1' }
  return doc
}

const cutBox = (id: string, at: Vec2, size: FreeShape['size'], lift: number, levelId = 'ground'): FreeShape => ({
  ...newShape(id, levelId, 'box', 'cut', at),
  lift,
  size,
})

/** The meshes of a room's part: its slab (`slabEdge` among its parts) or its ceiling. */
function partMeshes(part: 'slabEdge' | 'ceiling'): Mesh[] {
  return rig.find(isMesh).filter((mesh) => {
    const tag = pickOf(mesh)
    if (!tag) return false
    return part === 'ceiling' ? 'part' in tag && tag.part === 'ceiling' : 'parts' in tag && !!tag.parts?.includes('slabEdge')
  })
}

/** The area of a mesh's faces whose world normal points this way (y: 1 up, -1 down), in the given groups (all when left out). */
function areaFacing(mesh: Mesh, y: 1 | -1, groups?: number[]): number {
  mesh.updateWorldMatrix(true, false)
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  const ranges = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }]
  let area = 0
  for (const { start, count: size, materialIndex = 0 } of ranges) {
    if (groups && !groups.includes(materialIndex)) continue
    for (let i = start; i < start + size; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      if (normal.y * y > 0 && Math.abs(normal.y) > normal.length() * 0.99) area += normal.length() / 2
    }
  }
  return area
}

/** Each triangle of a mesh in world space: its centre, its normal and its group. */
function triangles(mesh: Mesh): { centre: Vector3; normal: Vector3; group: number }[] {
  mesh.updateWorldMatrix(true, false)
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
  return geometry.groups.flatMap(({ start, count, materialIndex = 0 }) => {
    const found = []
    for (let i = start; i < start + count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
      found.push({ centre: a.clone().add(b).add(c).divideScalar(3), normal: b.clone().sub(a).cross(c.clone().sub(a)).normalize(), group: materialIndex })
    }
    return found
  })
}

describe('a cut through a level’s slab (SPEC v14 rule 17)', () => {
  it('opens a hole of its section in the room’s slab, its sides in the edge finish, and the same hole in the ceiling under it', async () => {
    await load(twoStoreys())
    const [slab] = partMeshes('slabEdge')
    const [ceiling] = partMeshes('ceiling')
    const [slabTop, ceilingArea] = [areaFacing(slab, 1, [0]), areaFacing(ceiling, -1)]
    const uncut = slab.geometry
    // From the ground, 2.5 to 3.5 m: right through the slab (3 to 3.2) and the ceiling under it.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 2.5)))
    const [cutSlab] = partMeshes('slabEdge')
    const [cutCeiling] = partMeshes('ceiling')
    expect(cutSlab.geometry).not.toBe(uncut)
    expect(areaFacing(cutSlab, 1, [0])).toBeCloseTo(slabTop - 1, 3)
    expect(areaFacing(cutCeiling, -1)).toBeCloseTo(ceilingArea - 1, 3)
    // The hole's sides: upright faces inside the box's section, all in the edge and underside's group.
    const sides = triangles(cutSlab).filter(({ normal, centre }) => Math.abs(normal.y) < 0.5 && Math.abs(centre.x) < 0.5 + 1e-4 && Math.abs(centre.z) < 0.5 + 1e-4)
    expect(sides.length).toBeGreaterThan(0)
    expect(new Set(sides.map(({ group }) => group))).toEqual(new Set([1]))
    // Only the ceiling's face is drawn: nothing in it faces up or sideways.
    expect(triangles(cutCeiling).every(({ normal }) => normal.y < -0.99)).toBe(true)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('cuts a slab and the ceiling under it with a cut shape of the level above, whatever level it is on', async () => {
    await load(twoStoreys())
    const [slabTop, ceilingArea] = [areaFacing(partMeshes('slabEdge')[0], 1, [0]), areaFacing(partMeshes('ceiling')[0], -1)]
    // A box on level 1 turned upside down about its bottom, 0.1 m up: it hangs from 3.3 m down to 2.3 m, through the slab.
    await commit((draft) => void (draft.shapes.c = { ...cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 0.1, 'l1'), rotation: { yaw: 0, pitch: Math.PI, roll: 0 } }))
    expect(areaFacing(partMeshes('slabEdge')[0], 1, [0])).toBeCloseTo(slabTop - 1, 3)
    expect(areaFacing(partMeshes('ceiling')[0], -1)).toBeCloseTo(ceilingArea - 1, 3)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('leaves the ceiling whole under a cut that only notches the slab’s top', async () => {
    await load(twoStoreys())
    const [slab] = partMeshes('slabEdge')
    const [ceiling] = partMeshes('ceiling')
    const slabTop = areaFacing(slab, 1, [0])
    const [uncut, whole] = [slab.geometry, ceiling.geometry]
    // From 3.1 to 3.6 m: into the slab's top, not through it.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 0.5, z: 1 }, 3.1)))
    const [notched] = partMeshes('slabEdge')
    expect(notched.geometry).not.toBe(uncut)
    expect(areaFacing(notched, 1, [0])).toBeCloseTo(slabTop - 1, 3)
    expect(partMeshes('ceiling')[0].geometry).toBe(whole)
  })

  it('leaves the slab as it was under a doorway-like cut standing on the level-1 floor', async () => {
    await load(twoStoreys())
    const [slab, ceiling] = [partMeshes('slabEdge')[0].geometry, partMeshes('ceiling')[0].geometry]
    // On level 1 at lift 0: its bottom is the level's floor, a hair under the slab's top.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 2, z: 1 }, 0, 'l1')))
    expect(partMeshes('slabEdge')[0].geometry).toBe(slab)
    expect(partMeshes('ceiling')[0].geometry).toBe(ceiling)
  })

  it('opens the slab right through under a cut whose top ends at the level’s floor, skin and all', async () => {
    await load(twoStoreys())
    const [slabTop, ceilingArea] = [areaFacing(partMeshes('slabEdge')[0], 1, [0]), areaFacing(partMeshes('ceiling')[0], -1)]
    // From the ground, 2.5 m up to 3.2 m: the level's floor, under the slab's top.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 0.7, z: 1 }, 2.5)))
    expect(areaFacing(partMeshes('slabEdge')[0], 1, [0])).toBeCloseTo(slabTop - 1, 3)
    expect(areaFacing(partMeshes('ceiling')[0], -1)).toBeCloseTo(ceilingArea - 1, 3)
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('opens a nested room’s slab and the ceiling under it through, though its top stands a nest step higher', async () => {
    const doc = twoStoreys()
    // A smaller room inside the upper one: its slab's top is a nest step over the outer one's.
    for (const [id, ends] of Object.entries({ a: [-1, -1, 1, -1], b: [1, -1, 1, 1], c: [1, 1, -1, 1], d: [-1, 1, -1, -1] } as Record<string, [number, number, number, number]>)) {
      doc.walls[`in-${id}`] = { ...docWith({ [id]: ends }).walls[id], id: `in-${id}`, levelId: 'l1' }
    }
    await load(doc)
    const slabs = () => partMeshes('slabEdge').map((mesh) => areaFacing(mesh, 1, [0]))
    const before = slabs()
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 0.5, y: 0.7, z: 0.5 }, 2.5)))
    // The inner room's slab over the box loses its section. v42 (SPEC v42 rule F3): the outer room's slab has the inner
    // one's taken out of it (no two slabs over one spot), so it loses nothing here.
    const lost = slabs().map((area, i) => before[i] - area).sort((p, q) => p - q)
    expect(lost).toEqual([expect.closeTo(0, 3), expect.closeTo(0.25, 3)])
    expect(useCutState.getState().failed.size).toBe(0)
  })

  it('cuts a drawn floor’s slab on an upper level', async () => {
    const doc = twoStoreys()
    doc.floors.f = {
      id: 'f',
      levelId: 'l1',
      nodes: [{ x: 4, z: -2 }, { x: 8, z: -2 }, { x: 8, z: 2 }, { x: 4, z: 2 }],
      finish: DEFAULT_FINISH.floor('oak'),
      height: 0,
      sideFinish: DEFAULT_FINISH.wall(),
    }
    await load(doc)
    const floorSlab = () => rig.find(isMesh).find((mesh) => mesh.parent && pickOf(mesh.parent) && 'selection' in pickOf(mesh.parent)! && (pickOf(mesh.parent) as { selection: { id: string } }).selection.id === 'f')!
    const before = floorSlab()
    const top = areaFacing(before, 1, [0])
    const uncut = before.geometry
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 6, z: 0 }, { x: 1, y: 1, z: 1 }, 2.5)))
    const after = floorSlab()
    expect(after.geometry).not.toBe(uncut)
    expect(areaFacing(after, 1, [0])).toBeCloseTo(top - 1, 3)
  })

  it('draws every slab and ceiling as the very geometry it had while no cut reaches it', async () => {
    await load(twoStoreys())
    const slab = partMeshes('slabEdge')[0].geometry
    const ceiling = partMeshes('ceiling')[0].geometry
    // A cut on the ground, far from the house.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 10, z: 10 }, { x: 1, y: 1, z: 1 }, 0)))
    expect(partMeshes('slabEdge')[0].geometry).toBe(slab)
    expect(partMeshes('ceiling')[0].geometry).toBe(ceiling)
    // Taken away again, the cut leaves the geometry it found.
    await commit((draft) => void (draft.shapes.c = cutBox('c', { x: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 2.5)))
    expect(partMeshes('slabEdge')[0].geometry).not.toBe(slab)
    expect(partMeshes('ceiling')[0].geometry).not.toBe(ceiling)
    await commit((draft) => void delete draft.shapes.c)
    expect(partMeshes('slabEdge')[0].geometry).toBe(slab)
    expect(partMeshes('ceiling')[0].geometry).toBe(ceiling)
  })
})

describe('a cut on a room floor with a pit', () => {
  it('keeps the sunken floor’s pit open where a cut box carves the floor elsewhere', async () => {
    const doc = docWith(ROOM)
    doc.floors.pit = {
      id: 'pit',
      levelId: 'ground',
      nodes: [{ x: -1.5, z: -1.5 }, { x: -0.5, z: -1.5 }, { x: -0.5, z: -0.5 }, { x: -1.5, z: -0.5 }],
      finish: DEFAULT_FINISH.floor('oak'),
      height: -0.3,
      sideFinish: DEFAULT_FINISH.wall(),
    }
    doc.shapes.c = cutBox('c', { x: 1, z: 1 }, { x: 1, y: 1, z: 1 }, 0)
    await act(async () => useUI.setState({ activeLevelId: 'ground' }))
    await load(doc)
    const [room] = rig.find(isMesh).filter((mesh) => {
      const tag = pickOf(mesh)
      return !!tag && 'part' in tag && tag.part === 'floor' && 'room' in tag
    })
    // Carved (the cut reaches it), and open over the pit: no face of the room floor lies over it.
    expect(room.geometry.groups.length).toBeGreaterThan(0)
    const over = triangles(room).filter(({ centre }) => centre.x > -1.5 && centre.x < -0.5 && centre.z > -1.5 && centre.z < -0.5)
    expect(over).toEqual([])
    const overCut = triangles(room).filter(({ centre, normal }) => normal.y > 0.99 && Math.abs(centre.x - 1) < 0.5 && Math.abs(centre.z - 1) < 0.5)
    expect(overCut).toEqual([])
    expect(useCutState.getState().failed.size).toBe(0)
  })
})

describe('a sunken floor’s rim (SPEC v14 rule 21)', () => {
  it('takes the split house’s lounge pit sides up to the room floor’s top', () => {
    const doc = referenceHouses()['split-house']
    const rooms = roomsFor(doc, 'ground')
    const [pit] = pitsOf(doc)
    const lounge = rooms.find((room) => pitsInRoom(doc, room.polygon).length > 0)!
    expect(lounge).toBeDefined()
    expect(pitRim(rooms, pit.outline)).toBe(roomFloorHeights(rooms).get(lounge.id))
    expect(pitRim(rooms, pit.outline)).toBeGreaterThan(0)
  })

  it('keeps a pit outside every room at the ground', () => {
    const rooms = roomsFor(docWith(ROOM), 'ground')
    expect(pitRim(rooms, [{ x: 5, z: 5 }, { x: 6, z: 5 }, { x: 6, z: 6 }])).toBe(0)
  })

  it('draws the sides up to there', async () => {
    const doc = referenceHouses()['split-house']
    await act(async () => useUI.setState({ activeLevelId: doc.levels.at(-1)!.id }))
    await load(doc)
    const rooms = roomsFor(doc, 'ground')
    const [pit] = pitsOf(doc)
    const sides = rig.find(isMesh).filter((mesh) => {
      const tag = pickOf(mesh)
      return !!tag && 'part' in tag && tag.part === 'sides'
    })
    const tops = sides.map((mesh) => {
      mesh.updateWorldMatrix(true, false)
      const box = (mesh.geometry as BufferGeometry).clone().applyMatrix4(mesh.matrixWorld)
      box.computeBoundingBox()
      return box.boundingBox!
    })
    const pitSides = tops.find((box) => box.min.y < -0.01)!
    expect(pitSides.max.y).toBeCloseTo(pitRim(rooms, pit.outline), 6)
  })
})

