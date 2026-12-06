// Room finishes drawn: a room's floor and ceiling, and the ceiling colour on the edge of the slab above.
import { act } from 'react'
import { Mesh, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoomFinish, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'
import { floorMaterial, slabEdgeFor } from './materials'

const BASE = 3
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
      finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() },
    }
  })

const pinned = (at: { x: number; z: number }, levelId: string): RoomFinish => ({
  id: `room-${levelId}`,
  levelId,
  at,
  floor: { kind: 'carpet', color: 'rose' },
  ceiling: { kind: 'brick', color: 'sky' },
})

function twoStoreys(rooms: RoomFinish[] = []): HouseDoc {
  const doc = docWith({})
  doc.levels = [
    { id: 'ground', height: BASE },
    { id: 'l1', height: 3 },
  ]
  for (const wall of [...room('ground'), ...room('l1')]) doc.walls[wall.id] = wall
  for (const finish of rooms) doc.rooms[finish.id] = finish
  return doc
}

let rig: Rig

async function open(activeLevelId: string, doc: HouseDoc) {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId })
  rig = await mountScene(<FloorsLayer />)
}

const meshes = () => rig.find(isMesh)
/** a ceiling is the one mesh whose faces point down, and that no ray may hit */
const ceilings = () => meshes().filter((m) => m.geometry.getAttribute('normal')?.getY(0) === -1)
const hex = (material: unknown) => (material as MeshStandardMaterial).color.getHexString()

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('a room with a finish', () => {
  it('lays its floor on the ground and its ceiling under the slab above', async () => {
    await open('l1', twoStoreys([pinned({ x: 0, z: 0 }, 'ground')]))
    const [ceiling] = ceilings()
    expect(ceilings()).toHaveLength(1)
    expect(ceiling.material).toBe(slabEdgeFor({ kind: 'brick', color: 'sky' }))
    expect(hex(ceiling.material)).toBe('9cbcd0')
    // Just under the slab's underside, which hangs SLAB_THICKNESS below the upper level's floor, wherever that is.
    const underside = levelBase(useHouse.getState().doc, 'l1') - SLAB_THICKNESS
    const box = worldBox(ceiling)
    expect(box.min.y).toBeLessThan(underside)
    expect(box.min.y).toBeCloseTo(underside, 2)
    expect(box.max.x).toBeCloseTo(4, 3)
  })

  it('hangs an inner room ceiling below the outer one, so the two never share a plane', async () => {
    const doc = twoStoreys([pinned({ x: 0, z: 0 }, 'ground')])
    const inner: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    inner.forEach(([x, z], i) => {
      const [x2, z2] = inner[(i + 1) % 4]
      doc.walls[`in${i}`] = { ...room('ground')[0], id: `in${i}`, a: { x, z }, b: { x: x2, z: z2 } }
    })
    await open('l1', doc)
    const [small, large] = ceilings()
      .map((ceiling) => worldBox(ceiling))
      .sort((p, q) => p.max.x - q.max.x)
    expect(ceilings()).toHaveLength(2)
    expect(small.max.x).toBeCloseTo(1, 3)
    expect(small.min.y).toBeLessThan(large.min.y - 1e-4)
  })

  it('is never picked, and casts no shadow', async () => {
    await open('l1', twoStoreys())
    const [ceiling] = ceilings()
    expect(ceiling.raycast).not.toBe(Mesh.prototype.raycast)
    expect([ceiling.castShadow, ceiling.receiveShadow]).toEqual([false, true])
  })

  it('shows its floor on the ground', async () => {
    await open('ground', twoStoreys([pinned({ x: 0, z: 0 }, 'ground')]))
    const floor = meshes().find((m) => m.material === floorMaterial({ kind: 'carpet', color: 'rose' }))
    expect(floor).toBeDefined()
  })

  it('paints the edge of the slab above in the ceiling colour of the room below', async () => {
    await open('l1', twoStoreys([pinned({ x: 0, z: 0 }, 'ground')]))
    const slab = meshes().find((m) => Array.isArray(m.material))!
    const [, edge] = slab.material as MeshStandardMaterial[]
    expect(edge).toBe(slabEdgeFor({ kind: 'brick', color: 'sky' }))
  })
})

describe('a room without one', () => {
  it('gets oak, a chalk ceiling and a chalk slab edge', async () => {
    await open('l1', twoStoreys())
    const chalk = slabEdgeFor(DEFAULT_FINISH.wall())
    expect(ceilings()[0].material).toBe(chalk)
    const slab = meshes().find((m) => Array.isArray(m.material))!
    expect(slab.material).toEqual([floorMaterial(DEFAULT_FINISH.floor('oak')), chalk])
  })

  it('ignores a finish pinned outside every room', async () => {
    await open('l1', twoStoreys([pinned({ x: 40, z: 40 }, 'ground')]))
    expect(ceilings()[0].material).toBe(slabEdgeFor(DEFAULT_FINISH.wall()))
  })
})

describe('no level above', () => {
  it('draws no ceiling', async () => {
    const doc = twoStoreys()
    doc.levels = [doc.levels[0]]
    for (const id of Object.keys(doc.walls)) if (id.startsWith('l1')) delete doc.walls[id]
    await open('ground', doc)
    expect(ceilings()).toHaveLength(0)
  })

  it('draws no ceiling while the level above is hidden', async () => {
    await open('ground', twoStoreys([pinned({ x: 0, z: 0 }, 'ground')]))
    expect(ceilings()).toHaveLength(0)
  })
})

it('keeps the room click wiring', async () => {
  await open('ground', twoStoreys())
  const floor = meshes().find((m) => m.material === floorMaterial(DEFAULT_FINISH.floor('oak')))!
  expect(floor.raycast).toBe(Mesh.prototype.raycast)
  await act(async () => useUI.getState().setTool('wall'))
  expect(floor.raycast).not.toBe(Mesh.prototype.raycast)
})
