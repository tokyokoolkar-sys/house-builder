// A facade layer on a repeated wall: every copy is in the house as shown, so every copy draws its layer and the
// walker meets it (SPEC v12 repeats, v16 rule 14). Tests the view the layer and the walker both read.
import { InstancedMesh } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { Facade, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { meetings } from '../../scene/walk/meets'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { FacadeLayer } from './FacadeLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const boards: Facade = { kind: 'boards', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: '#f6f1e7' } }

/** A 4 m wall repeated three times, 3 m along z, with boards on its left face. */
function repeated(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.walls.w.facade = { left: boards }
  doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 3 }, count: 3 }
  return doc
}

describe('a repeated wall with a facade (SPEC v12, v16 rule 14)', () => {
  it('a repeated wall copy has its facade in the view, which the walker meets', () => {
    const doc = repeated()
    const view = houseView(doc)
    const copies = Object.values(view.walls).filter((w) => w.facade?.left)
    expect(copies).toHaveLength(3)
    // The walker's blockers gain one layer box per copy: the same house without the facade has three fewer.
    const bare = repeated()
    for (const wall of Object.values(bare.walls)) delete wall.facade
    expect(meetings(doc).blockers.length - meetings(bare).blockers.length).toBe(3)
  })
})

describe('the layer as drawn for a repeat', () => {
  let rig: Rig
  beforeEach(async () => {
    useHouse.getState().load(repeated())
    useUI.setState({ tool: 'select', activeLevelId: 'ground' })
    rig = await mountScene(<FacadeLayer />)
  })

  it('draws three layers for a wall repeated three times with boards', () => {
    const layers = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)
    expect(layers).toHaveLength(3)
    for (const layer of layers) expect(layer.count).toBeGreaterThan(0)
    expect(rig.find(isMesh).length).toBeGreaterThanOrEqual(3)
  })
})
