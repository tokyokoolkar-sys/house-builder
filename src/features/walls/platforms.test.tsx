// Walls standing on platforms (SPEC v13 rules 10, 11, 13, 15): drawn from their bottom to their top, their openings
// with them, joined on plan as before, and kept in their repeats when split or joined.
import { Box3, MeshStandardMaterial, type Mesh } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { referenceHouses } from '../../dev/referenceHouses'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { openingTopFor } from '../openings/limit'
import { OpeningMeshes } from '../openings/OpeningMeshes'
import { specProblem } from '../openings/placement'
import { cutHeight } from './cutStore'
import { insertWalls } from './graph'
import { wallBands } from './joins'
import { healJoints } from './place'
import { addOpening, docWith } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const platform = (height: number): FloorShape => ({
  id: 'p',
  levelId: 'ground',
  nodes: [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 4 },
    { x: 0, z: 4 },
  ],
  finish: { kind: 'oak', color: '#be9060' },
  height,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

/** One 4 m wall along x, standing at `base`, with a small window in its middle (sill 1.2, top 2.2). */
function raised(base?: number): HouseDoc {
  const doc = addOpening(docWith({ w: [0, 2, 4, 2] }), 'x', 'w', 2, 'windowSmall')
  if (base !== undefined) doc.walls.w.base = base
  return doc
}

const splitHouse = () => referenceHouses()['split-house']
const standingWall = (doc: HouseDoc) => Object.values(doc.walls).find((w) => w.base === 0.45)!

let rig: Rig | undefined
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
})
beforeEach(() => {
  useUI.setState({ tool: 'select', cutaway: 'up', activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
})

/** The lowest and highest point of the walls' bodies, or of the openings' parts. */
async function heights(doc: HouseDoc, content: 'walls' | 'openings'): Promise<[number, number]> {
  useHouse.getState().load(doc)
  rig = await mountScene(content === 'walls' ? <WallMeshes /> : <OpeningMeshes />)
  // A wall's boxes wear one material per face; the ground catcher under the scene wears one.
  const meshes = rig.find(isMesh).filter((m): m is Mesh => (content === 'walls' ? Array.isArray(m.material) : m.material instanceof MeshStandardMaterial))
  const box = meshes.reduce((all, m) => all.union(worldBox(m)), new Box3())
  const r = (v: number) => Math.round(v * 1000) / 1000 + 0
  return [r(box.min.y), r(box.max.y)]
}

describe('a wall standing on a platform', () => {
  it('in split-house, is drawn in one band from 0.45 up to the 3 m ceiling', () => {
    const doc = splitHouse()
    const wall = standingWall(doc)
    // v42 (SPEC v42 rule F6): its ends meet no wall, so each reaches half the wall past its point.
    expect(wallBands(doc, 'ground').get(wall.id)).toEqual([{ bottom: 0, top: 2.55, ends: [WALL_THICKNESS / 2, WALL_THICKNESS / 2] }])
    useHouse.getState().load(doc)
    expect(cutHeight(wall.id)).toBe(2.55)
  })

  it('draws its body from its bottom to its top; with no bottom, exactly as before', async () => {
    expect(await heights(raised(0.45), 'walls')).toEqual([0.45, 3])
    await rig!.unmount()
    expect(await heights(raised(), 'walls')).toEqual([0, 3])
  })

  it('carries its window up with it: the same window sits 0.45 higher', async () => {
    const [low] = await heights(raised(), 'openings')
    await rig!.unmount()
    const [high] = await heights(raised(0.45), 'openings')
    expect(Math.round((high - low) * 1000) / 1000).toBe(0.45)
  })

  it('is shorter, so an opening may reach only its top less its bottom', () => {
    const doc = raised(0.45)
    expect(openingTopFor(doc, doc.walls.w)).toBe(2.55)
    const tall = { ...doc.openings.x, sill: 1, height: 1.8 }
    expect(specProblem(doc, 'w', tall, 2, 'x')).toMatch(/^Too tall/)
    expect(specProblem(raised(), 'w', tall, 2, 'x')).toBeNull()
  })

  it('still joins a wall on the floor at a corner, each keeping its own bottom (a step shows)', () => {
    const doc = docWith({ low: [0, 0, 4, 0], high: [4, 0, 4, 4] })
    doc.walls.high.base = 0.45
    const bands = wallBands(doc, 'ground')
    // Under 0.45 only the floor wall stands, its ends free (v42 rule F6: half the wall past); above, both meet as two
    // walls at a corner do.
    const corner = wallBands(docWith({ low: [0, 0, 4, 0], high: [4, 0, 4, 4] }), 'ground')
    expect(bands.get('low')).toEqual([
      { bottom: 0, top: 0.45, ends: [WALL_THICKNESS / 2, WALL_THICKNESS / 2] },
      { bottom: 0.45, top: 3, ends: corner.get('low')![0].ends },
    ])
    expect(bands.get('high')).toEqual([{ bottom: 0, top: 2.55, ends: corner.get('high')![0].ends }])
  })
})

describe('drawing on a platform', () => {
  it('gives a drawn wall the platform under its middle, and leaves out the field off it', () => {
    const doc = docWith({})
    doc.floors.p = platform(0.45)
    const on = insertWalls(doc, [[{ x: 1, z: 1 }, { x: 3, z: 1 }]], 'ground', {}, { stand: true })
    const off = insertWalls(doc, [[{ x: 6, z: 1 }, { x: 8, z: 1 }]], 'ground', {}, { stand: true })
    const half = insertWalls(doc, [[{ x: 3, z: 3 }, { x: 7, z: 3 }]], 'ground', {}, { stand: true })
    if (!('doc' in on) || !('doc' in off) || !('doc' in half)) throw new Error('not drawn')
    expect(Object.values(on.doc.walls).map((w) => w.base)).toEqual([0.45])
    expect(Object.values(off.doc.walls).map((w) => 'base' in w)).toEqual([false])
    // Half on: its middle (5, 3) is off the platform.
    expect(Object.values(half.doc.walls).map((w) => 'base' in w)).toEqual([false])
  })

  it('in split-house, a new wall on the platform stands at 0.45', () => {
    const result = insertWalls(splitHouse(), [[{ x: -5, z: 3 }, { x: -3, z: 3 }]], 'ground', {}, { stand: true })
    if (!('doc' in result)) throw new Error('not drawn')
    const before = splitHouse()
    const added = Object.values(result.doc.walls).filter((w) => !Object.values(before.walls).some((o) => o.a.x === w.a.x && o.a.z === w.a.z && o.b.x === w.b.x && o.b.z === w.b.z))
    expect(added.map((w) => w.base)).toEqual([0.45])
  })

  it('without asking, as the reference houses build their walls, leaves bottoms alone', () => {
    const doc = docWith({})
    doc.floors.p = platform(0.45)
    const result = insertWalls(doc, [[{ x: 1, z: 1 }, { x: 3, z: 1 }]])
    if (!('doc' in result)) throw new Error('not drawn')
    expect(Object.values(result.doc.walls).some((w) => 'base' in w)).toBe(false)
  })
})

describe('repeats keep their split and joined walls (SPEC v13 rule 15)', () => {
  const repeated = () => {
    const doc = docWith({ a: [0, 0, 4, 0] })
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'a' }], along: { x: 0, y: 0, z: 2 }, count: 2 }
    return doc
  }

  it('makes the pieces of a member wall split by a drawn wall members, and leaves the given doc alone', () => {
    const doc = repeated()
    const result = insertWalls(doc, [[{ x: 2, z: -1 }, { x: 2, z: 1 }]])
    if (!('doc' in result)) throw new Error('not drawn')
    const pieces = Object.values(result.doc.walls).filter((w) => w.a.z === 0 && w.b.z === 0).map((w) => w.id)
    expect(pieces).toHaveLength(2)
    expect(result.doc.repeats.r.members.map((m) => m.id).sort()).toEqual([...pieces].sort())
    expect(doc.repeats.r.members).toEqual([{ kind: 'wall', id: 'a' }])
  })

  it('keeps the joined wall in the repeat when a member is joined into its neighbour', () => {
    const doc = docWith({ first: [0, 0, 2, 0], second: [2, 0, 4, 0] })
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'second' }], along: { x: 0, y: 0, z: 2 }, count: 2 }
    healJoints(doc, [{ x: 2, z: 0 }])
    expect(Object.keys(doc.walls)).toEqual(['first'])
    expect(doc.repeats.r.members).toEqual([{ kind: 'wall', id: 'first' }])
  })

  it('never joins two walls of different bottoms', () => {
    const doc = docWith({ first: [0, 0, 2, 0], second: [2, 0, 4, 0] })
    doc.walls.second.base = 0.45
    healJoints(doc, [{ x: 2, z: 0 }])
    expect(Object.keys(doc.walls).sort()).toEqual(['first', 'second'])
  })
})
