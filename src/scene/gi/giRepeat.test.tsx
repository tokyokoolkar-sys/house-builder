// v36 (SPEC v36 rule 9 b): a house with a repeat lights as before. RepeatLayer sets its copies' matrices again on every
// commit, so the light's signature reads what they hold, not their version.
import { act } from 'react'
import { InstancedMesh } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { Column, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { RepeatLayer } from '../../features/repeat/RepeatLayer'
import { docWith } from '../../features/walls/testDocs'
import { mountScene } from '../../features/walls/testRig'
import { giMeshes, meshSignature } from './giSource'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const column: Column = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'square', width: 0.1, height: 3, finish: { kind: 'metal', color: 'charcoal' } }

function doc(): HouseDoc {
  const d = docWith({ w: [10, 0, 14, 0] })
  d.columns.c = column
  d.repeats.r = { id: 'r', members: [{ kind: 'column', id: 'c' }], along: { x: 1, y: 0, z: 0 }, count: 4 }
  return d
}

describe('the light and a repeat (v36)', () => {
  it("a commit that touches nothing the repeat draws leaves the light's signature as it was; a longer step changes it", async () => {
    useHouse.getState().load(doc())
    useUI.setState({ tool: 'select', activeLevelId: 'ground' })
    const rig = await mountScene(<RepeatLayer />)
    const copies = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)
    expect(copies.length).toBeGreaterThan(0)
    const scene = copies[0].parent!
    const signature = () => {
      scene.updateMatrixWorld()
      return meshSignature(giMeshes(scene))
    }
    const before = signature()
    const version = copies[0].instanceMatrix.version
    await act(async () => useHouse.getState().commit('Custom colour', (draft) => void draft.customColors.unshift('#123456')))
    // The copies were set again (a new version) to the same places.
    expect(rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)[0]).toBe(copies[0])
    expect(copies[0].instanceMatrix.version).toBeGreaterThan(version)
    expect(signature()).toBe(before)
    await act(async () => useHouse.getState().commit('Longer step', (draft) => void (draft.repeats.r.along = { x: 1.5, y: 0, z: 0 })))
    expect(signature()).not.toBe(before)
    await rig.unmount()
  })
})
