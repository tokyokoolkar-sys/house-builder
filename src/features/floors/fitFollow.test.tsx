// v42 phase 1 review: drawn floors follow the walls they fit to, and hidden parts and undrawn levels cut nothing.
import { act } from 'react'
import { Box3, Texture, type Mesh } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { roofCuts } from '../roofs/roofCuts'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { floorCuts } from './fit'
import { FloorsLayer } from './FloorsLayer'

// There is no canvas to paint the textures on here.
vi.mock('./textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

const rect = (x1: number, z1: number, x2: number, z2: number): Vec2[] => [
  { x: x1, z: z1 },
  { x: x2, z: z1 },
  { x: x2, z: z2 },
  { x: x1, z: z2 },
]

const floor = (id: string, levelId: string, nodes: Vec2[], height = 0): FloorShape => ({
  id,
  levelId,
  nodes,
  finish: { kind: 'oak', color: '#b98a5e' },
  height,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

const flatRoof = (id: string, nodes: Vec2[]): RoofShape => ({
  id,
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'flat',
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' },
  ends: { kind: 'plaster', color: 'chalk' },
})

let rig: Rig | null = null
afterEach(async () => {
  await rig?.unmount()
  rig = null
})

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))

/** The smallest z the drawn floor `id` reaches. */
function minZ(id: string): number {
  const meshes = rig!.find(isMesh).filter((mesh: Mesh) => {
    const tag = pickOf(mesh)
    return !!tag && 'selection' in tag && tag.selection?.kind === 'floor' && tag.selection.id === id
  })
  return meshes.reduce((all, mesh) => all.union(worldBox(mesh)), new Box3()).min.z
}

describe('a raised platform beside a wall (review: its own walls stay in the key)', () => {
  it('follows the wall it carries on from when that wall moves or thickens', async () => {
    // Its south edge carries on the wall's line from the wall's end, so it reaches the wall's face (v11).
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.floors.p = floor('p', 'ground', rect(4, 0, 6, 2), 0.45)
    useHouse.getState().load(doc)
    useUI.setState({ activeLevelId: 'ground' })
    rig = await mountScene(<FloorsLayer />)
    expect(minZ('p')).toBeCloseTo(-0.077, 3)
    await act(async () => useHouse.getState().commit('Thicken', (draft) => void (draft.walls.w.thickness = 0.4)))
    await settle()
    expect(minZ('p')).toBeCloseTo(-0.202, 3)
    await act(async () => useHouse.getState().commit('Shorten', (draft) => void (draft.walls.w.b = { x: 3, z: 0 })))
    await settle()
    expect(minZ('p')).toBeCloseTo(0, 3)
  })
})

describe('what is not drawn cuts nothing (review)', () => {
  it('leaves a floor whole under a hidden later floor', () => {
    const doc: HouseDoc = docWith({})
    doc.floors.a = floor('a', 'ground', rect(0, 0, 4, 4))
    doc.floors.b = { ...floor('b', 'ground', rect(2, 0, 6, 4)), hidden: true }
    expect(floorCuts(doc, doc.floors.a)).toEqual([])
  })

  it('leaves a flat roof whole under a hidden later roof, a hidden terrace above, or a level above not drawn', () => {
    const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] })
    doc.levels.push({ id: 'l1', height: 3 })
    doc.roofs.a = flatRoof('a', rect(0, 0, 8, 4))
    doc.roofs.b = { ...flatRoof('b', rect(6, 0, 10, 4)), hidden: true }
    doc.floors.t = { ...floor('t', 'l1', rect(4, 0, 8, 4)), hidden: true }
    expect(roofCuts(doc, doc.roofs.a)).toEqual([])
    // A changed house is a new doc, as every commit makes.
    const shown = structuredClone(doc)
    delete shown.floors.t.hidden
    expect(roofCuts(shown, shown.roofs.a)).toHaveLength(1)
    // The same doc, asked again, as the selectors of every roof do on each change: worked out once.
    expect(roofCuts(shown, shown.roofs.a)).toBe(roofCuts(shown, shown.roofs.a))
    expect(roofCuts(shown, shown.roofs.a, false)).toEqual([])
  })

  it('works a dragged floor out afresh, not from what was worked out for the stored one', () => {
    const doc = docWith({})
    doc.floors.a = floor('a', 'ground', rect(0, 0, 4, 4), 0.05)
    doc.floors.b = floor('b', 'ground', rect(2, 0, 6, 4), 0.05)
    expect(floorCuts(doc, doc.floors.a)).toHaveLength(1)
    // Dragged clear of b, nothing is cut out of it (the stored floor's answer has b in it).
    expect(floorCuts(doc, { ...doc.floors.a, nodes: rect(-4, 0, 0, 4) })).toEqual([])
    expect(floorCuts(doc, { ...doc.floors.a, nodes: rect(1, 0, 3, 4) })).toHaveLength(1)
    expect(floorCuts(doc, { ...doc.floors.b, nodes: rect(8, 0, 9, 1) })).toEqual([])
  })
})
