// A plant pulled larger is stretched at once and grown anew in its turn (SPEC v57 rule 16).
import { act } from 'react'
import { Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig } from '../walls/testRig'
import { furnitureGeometry, holdGeometry } from './furnitureGeometry'
import { FurnitureLayer } from './FurnitureLayer'
import { kindInfo } from './furnitureKinds'
import { endSizing, sizePieces, useFurnitureSizing } from './furnitureSizing'

vi.mock('@react-three/drei', () => ({ Edges: () => null, Line: () => null, Html: () => null }))

const plant = (id: string, more: Partial<Furniture> = {}): Furniture => {
  const kind = more.kind ?? 'shrub'
  const { width, depth, height } = kindInfo(kind)
  return { id, levelId: 'ground', kind, at: { x: 0, z: 0 }, rotationDeg: 0, width, depth, height, ...more }
}

let rig: Rig
async function open(pieces: Furniture[]) {
  const house = emptyDoc()
  for (const one of pieces) house.furniture[one.id] = one
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
  rig = await mountScene(<FurnitureLayer />, { width: 1000, height: 1000 })
}
const own = (id: string) => useHouse.getState().doc.furniture[id]
const meshOf = (id: string) => rig.find((o): o is Mesh => o instanceof Mesh && JSON.stringify(o.userData).includes(`"id":"${id}"`))[0]
const size = (ids: string[], by: number) => act(async () => void sizePieces(ids.map(own), 'right', by))
const near = (value: number) => expect.closeTo(value, 6)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useFurnitureSizing.setState({ sized: null })
})
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('a plant that is made larger', () => {
  it('has its new size at once, in the body it had, and a moment later the body grown for that size', async () => {
    await open([plant('p', { width: 1, mirrored: true })])
    const before = meshOf('p').geometry
    await size(['p'], 0.5)
    expect(meshOf('p').geometry).toBe(before)
    expect(meshOf('p').scale.toArray()).toEqual([near(-1.5), 1, 1])
    await rig.frame()
    await rig.frame()
    expect(meshOf('p').geometry).toBe(furnitureGeometry({ ...own('p'), width: 1.5 }))
    expect(meshOf('p').scale.toArray()).toEqual([-1, 1, 1])
    // Let go there, and taken back, it is the same.
    await act(async () => endSizing(true))
    expect(own('p').width).toBe(1.5)
    expect([meshOf('p').geometry, meshOf('p').scale.x]).toEqual([furnitureGeometry(own('p')), -1])
    await act(async () => useHouse.getState().undo())
    expect(meshOf('p').scale.x).toBeCloseTo(-1 / 1.5, 6)
    await rig.frame()
    await rig.frame()
    expect([meshOf('p').geometry, meshOf('p').scale.x]).toEqual([before, -1])
  })

  it('takes its turn among several: one new body a picture, however many are pulled, and all are exact in the end', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    await open(ids.map((id) => plant(id)))
    const bodies = () => ids.map((id) => meshOf(id).geometry)
    await size(ids, 0.3)
    let last = bodies()
    const swapped: number[] = []
    for (let i = 0; i < 8; i++) {
      await rig.frame()
      const now = bodies()
      swapped.push(now.filter((body, k) => body !== last[k]).length)
      last = now
    }
    expect(Math.max(...swapped)).toBe(1)
    expect(swapped.reduce((sum, n) => sum + n)).toBe(5)
    expect(last).toEqual(ids.map((id) => furnitureGeometry({ ...own(id), width: own(id).width + 0.3 })))
    // Back at a size it had, each waits its turn too: its body went off the graphics card perhaps.
    await size(ids, 0)
    await rig.frame()
    expect(bodies().filter((body, k) => body !== last[k]).length).toBeLessThanOrEqual(1)
  })

  it('is grown for the newest size it was given, not for those the pull went through', async () => {
    await open([plant('p', { width: 1 })])
    for (const by of [0.1, 0.2, 0.3, 0.4]) await size(['p'], by)
    await rig.frame()
    await rig.frame()
    expect(meshOf('p').geometry).toBe(furnitureGeometry({ ...own('p'), width: 1.4 }))
  })

  it('is grown at once when it becomes another plant, as a sofa is made at once at any size', async () => {
    await open([plant('p'), plant('s', { kind: 'sofa-3' })])
    await act(async () => useHouse.getState().commit('Shape', (draft) => void (draft.furniture.p.shape = 'grass')))
    expect(meshOf('p').geometry).toBe(furnitureGeometry(own('p')))
    await size(['s'], 0.2)
    expect([meshOf('s').geometry, meshOf('s').scale.x]).toEqual([furnitureGeometry(useFurnitureSizing.getState().sized!.s), 1])
  })

  it('may be deleted, or hidden, while it waits', async () => {
    await open([plant('p'), plant('q')])
    await size(['p', 'q'], 0.2)
    await act(async () => useHouse.getState().commit('Delete', (draft) => void delete draft.furniture.p))
    await act(async () => useHouse.getState().commit('Hide', (draft) => void (draft.furniture.q.hidden = true)))
    for (let i = 0; i < 4; i++) await rig.frame()
    expect([meshOf('p'), meshOf('q')]).toEqual([undefined, undefined])
  })
})

it('a body is not thrown off the graphics card while a mesh draws it, however many sizes are made after it', () => {
  const body = furnitureGeometry(plant('kept', { kind: 'desk' }))
  const gone = vi.fn()
  body.addEventListener('dispose', gone)
  const release = holdGeometry(body)
  for (let i = 0; i < 60; i++) furnitureGeometry(plant('other', { kind: 'desk', width: 3 + i / 100 }))
  expect(gone).not.toHaveBeenCalled()
  release()
  expect(gone).toHaveBeenCalledTimes(1)
})
