// A wall drawn as prisms with nothing left to draw had a mesh with an empty material list, and the hover outline then
// threw on its first material ("Cannot read properties of undefined (reading 'visible')").
import { MeshStandardMaterial, type Mesh } from 'three'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadManifold } from '../../core/csg'
import type { Wall } from '../../core/types'
import { mountScene, type Rig } from './testRig'
import { WallBody } from './WallBody'

let rig: Rig | undefined
beforeAll(async () => {
  await loadManifold()
})
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
})

const wall = (length: number): Wall => ({
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: length, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})
const chalk = new MeshStandardMaterial()
/** The wall's meshes: each wears a list of materials, one per group (the rig adds a mesh of its own, with one). */
const meshes = () => rig!.find((o): o is Mesh => (o as Mesh).isMesh === true && Array.isArray((o as Mesh).material))

describe('a wall body drawn as prisms', () => {
  it('draws one mesh with its materials when there is wall to draw', async () => {
    rig = await mountScene(<WallBody wall={wall(4)} openings={[]} cutHeight={3} ends={[0, 0]} materialFor={() => chalk} raised={[{ s: 0, top: 3 }, { s: 4, top: 3 }]} />)
    expect(meshes()).toHaveLength(1)
    expect((meshes()[0].material as MeshStandardMaterial[]).length).toBeGreaterThan(0)
  })

  it('draws no mesh, rather than one with no materials, when nothing of the wall is left', async () => {
    rig = await mountScene(<WallBody wall={wall(0)} openings={[]} cutHeight={3} ends={[0, 0]} materialFor={() => chalk} raised={[{ s: 0, top: 3 }]} />)
    expect(meshes()).toHaveLength(0)
  })
})
