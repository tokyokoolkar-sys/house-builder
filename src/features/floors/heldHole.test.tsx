// v55 (SPEC v55 rule 31): while an arrow holds a stair its hole goes with it, and only what the hole touches is made anew.
import { act } from 'react'
import type { BufferGeometry, Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { bigHouse } from '../../dev/bigHouse'
import { groundSubscribers } from '../../scene/groundPointer'
import { endStairDrag, previewStair } from '../stairs/stairDrag'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import * as rooms from '../walls/rooms'
import * as fit from './fit'
import { FloorsLayer } from './FloorsLayer'
import * as slab from './slab'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
vi.mock('./slab', { spy: true })
vi.mock('./fit', { spy: true })
vi.mock('../walls/rooms', { spy: true })

let rig: Rig
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  rig = await mountScene(<FloorsLayer />)
})
afterEach(async () => {
  await act(async () => endStairDrag(false))
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

/** An L in the middle ground room of the second row (x -2 to 2, z -4 to 0) of the 40-room house. */
const stair: Stair = { id: 'bent', levelId: 'ground', at: { x: -1.6, z: -3.3 }, dir: 0, width: 0.8, finish: DEFAULT_FINISH.stair(), bends: [{ steps: 8, turn: 'right' }] }
const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]

async function open(active: 'ground' | 'up'): Promise<HouseDoc> {
  const doc = bigHouse()
  const up = doc.levels[1].id
  doc.stairs.bent = { ...stair, levelId: doc.levels[0].id }
  // Two floors drawn upstairs: one the stair comes up through, one far from it.
  for (const [id, nodes] of [['near', rect(-1, -3.5, 1, -1)], ['far', rect(5, 3, 6, 5)]] as const) {
    doc.floors[id] = { id, levelId: up, nodes, height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
  }
  await act(async () => {
    useHouse.getState().load(doc)
    useUI.setState({ activeLevelId: doc.levels[active === 'up' ? 1 : 0].id, tool: 'select', selection: null, selected: [], cutaway: 'up' })
  })
  return doc
}

/** Every mesh of the floors, by what it is and where, with its body. */
function bodies(): Map<string, BufferGeometry> {
  const list = new Map<string, BufferGeometry>()
  rig.find(isMesh).forEach((mesh: Mesh, i) => list.set(`${i} ${JSON.stringify(pickOf(mesh))}`, mesh.geometry))
  return list
}
const changed = (before: Map<string, BufferGeometry>) => [...bodies()].filter(([name, body]) => before.get(name) !== body).map(([name]) => name)
/** m² of its faces that look up and lie in this rectangle */
function areaIn(geometry: BufferGeometry, x0: number, x1: number): number {
  const at = geometry.getAttribute('position')
  let sum = 0
  for (let i = geometry.groups[0].start; i < geometry.groups[0].start + geometry.groups[0].count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((k) => ({ x: at.getX(k), z: at.getZ(k) }))
    if ((a.x + b.x + c.x) / 3 >= x0 && (a.x + b.x + c.x) / 3 <= x1) sum += Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2
  }
  return sum
}
const upSlabs = () => rig.find(isMesh).filter((mesh: Mesh) => { const tag = pickOf(mesh); return !!tag && 'parts' in tag && 'room' in tag })
const area = () => upSlabs().reduce((sum: number, mesh: Mesh) => sum + areaIn(mesh.geometry, -99, 99), 0)

/** How often what does not depend on a hole was worked out since the counts were cleared. */
const again = () => Object.fromEntries(Object.entries({ slabOutline: slab.slabOutline, tallInto: slab.tallInto, glassRoom: slab.glassRoom, roomSlabCuts: fit.roomSlabCuts, patchSlabs: fit.patchSlabs, computeRooms: rooms.computeRooms }).map(([name, made]) => [name, vi.mocked(made as () => unknown).mock.calls.length]))
const NONE = { slabOutline: 0, tallInto: 0, glassRoom: 0, roomSlabCuts: 0, patchSlabs: 0, computeRooms: 0 }

describe('the hole of a stair an arrow holds', () => {
  it('makes anew only the slab, the ceiling and the drawn floor it touches, and looks for no room again', async () => {
    const doc = await open('up')
    const held = doc.stairs.bent
    await act(async () => previewStair(held, ''))
    const [before, was] = [bodies(), area()]
    vi.clearAllMocks()
    await act(async () => previewStair({ ...held, width: 0.9 }, ''))
    // The slab over the room, that room's ceiling, and the near floor: a pad and what is under it.
    const names = changed(before)
    expect(names.length).toBeGreaterThanOrEqual(3)
    expect(names.length).toBeLessThanOrEqual(4)
    expect(area()).toBeLessThan(was - 0.3)
    // The closed and the open body of the room's slab, of the floor's pad and of what is under it, and the ceiling's two.
    expect(vi.mocked(slab.slabTriangles).mock.calls.length).toBeLessThanOrEqual(8)
    expect(slab.slabTriangles).toHaveBeenCalled()
    expect(again()).toEqual(NONE)
    // Let go: as it was.
    await act(async () => endStairDrag(false))
    expect(area()).toBeCloseTo(was, 6)
  })

  it('a hole that comes into the next room opens it, and closes it when it leaves', async () => {
    const doc = await open('up')
    const held = doc.stairs.bent
    await act(async () => previewStair(held, ''))
    const [before, was] = [bodies(), area()]
    await act(async () => previewStair({ ...held, at: { x: 0.4, z: -3.3 } }, ''))
    // Both slabs, both ceilings and the near floor.
    expect(changed(before).filter((name) => name.includes('"room"'))).toHaveLength(4)
    await act(async () => previewStair(held, ''))
    expect(area()).toBeCloseTo(was, 6)
  })

  it('does nothing upstairs while the ground is worked on and no slab is drawn', async () => {
    const doc = await open('ground')
    const held = doc.stairs.bent
    await act(async () => previewStair(held, ''))
    const before = bodies()
    vi.clearAllMocks()
    await act(async () => previewStair({ ...held, width: 0.9 }, ''))
    expect(changed(before)).toEqual([])
    expect(vi.mocked(slab.slabTriangles).mock.calls.length).toBe(0)
    expect(again()).toEqual(NONE)
  })
})
