// v24 (SPEC 24c H6): in Plan a wall hanging over the active level is a dashed outline, no body and no section; Select
// picks its footprint, and every other tool reaches the ground through it. Out of Plan it draws as any wall.
import { act } from 'react'
import { type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { planHangs, planSectioned } from './cutStore'
import { addOpening, docWith } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

// drei's Line needs a renderer: a stand-in keeps the props it was given.
vi.mock('@react-three/drei', async () => {
  const { createElement } = await import('react')
  return {
    Line: (props: Record<string, unknown>) =>
      createElement('object3D', { name: 'line', userData: { dashed: props.dashed, depthTest: props.depthTest, points: props.points } }),
    Html: () => null,
  }
})

/** Wall `h` from (-2, 0) to (2, 0), its bottom 2.3 m up on a 3.3 m ground, with a glass opening; wall `f` on the floor. */
function house(): HouseDoc {
  const doc = addOpening(docWith({ h: [-2, 0, 2, 0], f: [-2, 3, 2, 3] }), 'glass', 'h', 2, 'windowSmall')
  doc.levels = [{ id: 'ground', height: 3.3 }]
  doc.walls.h.base = 2.3
  return doc
}

let rig: Rig
const ground = { onClick: vi.fn() }
const spy = { height: 0, handlers: { current: ground }, point: { current: null } }

async function open(tool: ToolId, cameraMode: 'plan' | 'orbit' = 'plan') {
  useHouse.getState().load(house())
  useUI.getState().setTool(tool)
  useUI.setState({ cameraMode })
  rig = await mountScene(<WallMeshes />)
  groundSubscribers.add(spy)
}

const lines = () => rig.find((o): o is Object3D => o.name === 'line')
const footprint = () => rig.find((o): o is Mesh => isMesh(o) && o.name === 'hanging-footprint')
/** The painted wall bodies (one material per face), by the z they stand at. */
const bodiesAt = (z: number) =>
  rig.find(isMesh).filter((m) => Array.isArray(m.material) && Math.abs((worldBox(m).min.z + worldBox(m).max.z) / 2 - z) < 0.2)

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({ tool: 'select', editing: false, selection: null, selected: [], activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit', viewing: null })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('a hanging wall in Plan', () => {
  it('draws a dashed outline over everything, and no body and no section', async () => {
    await open('select')
    expect(planHangs('h')).toBe(true)
    expect(planSectioned('h')).toBe(false)
    expect(planHangs('f')).toBe(false)
    expect(bodiesAt(0)).toEqual([])
    expect(bodiesAt(3).length).toBeGreaterThan(0)
    const [line] = lines()
    expect(line.userData).toMatchObject({ dashed: true, depthTest: false })
    // Round its footprint: 4 m long, 0.15 m thick, closed.
    const points = line.userData.points as [number, number, number][]
    expect(points[0]).toEqual(points.at(-1))
    expect(Math.min(...points.map((p) => p[0]))).toBeCloseTo(-2)
    expect(Math.max(...points.map((p) => p[2]))).toBeCloseTo(0.075)
  })

  it('is picked by Select through its footprint', async () => {
    await open('select')
    await rig.click([1, 0.07, 0])
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'h' })
    expect(ground.onClick).not.toHaveBeenCalled()
  })

  it.each(['wall', 'floor', 'column'] as const)('lets the %s tool reach the ground under it', async (tool) => {
    await open(tool)
    const hits: unknown[] = []
    footprint()[0].raycast(undefined as never, hits as never)
    expect(hits).toEqual([])
    await rig.click([1, 0.07, 0])
    expect(ground.onClick).toHaveBeenCalled()
  })

  it('never takes a wall of a level above the active one for hanging', async () => {
    const doc = house()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.walls.up = { ...doc.walls.f, id: 'up', levelId: 'l1' }
    useHouse.getState().load(doc)
    useUI.setState({ cameraMode: 'plan' })
    rig = await mountScene(<WallMeshes />)
    expect(planHangs('up')).toBe(false)
    expect(planHangs('h')).toBe(true)
    await act(async () => useUI.getState().setActiveLevel('l1'))
    // From level 1 the ground's raised wall is below, drawn whole.
    expect(planHangs('h')).toBe(false)
  })

  it('draws as any wall out of Plan, and in Plan once lowered under 1.8 m', async () => {
    await open('select', 'orbit')
    expect(lines()).toEqual([])
    const box = worldBox(bodiesAt(0).sort((p, q) => worldBox(q).max.y - worldBox(p).max.y)[0])
    expect(box.min.y).toBeCloseTo(2.3)
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    expect(lines()).toHaveLength(1)
    await act(async () => {
      const doc = structuredClone(useHouse.getState().doc)
      doc.walls.h.base = 1.75
      useHouse.getState().load(doc)
    })
    expect(lines()).toEqual([])
    expect(bodiesAt(0).length).toBeGreaterThan(0)
  })
})
