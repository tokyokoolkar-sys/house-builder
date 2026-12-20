// v46 (SPEC v46 rule 26): the group ghost draws a blended floor's landed shape once placed, never placed twice.
import { Box3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../core/finishes'
import { extractGroup } from '../core/group'
import { useHouse } from '../core/store'
import type { FloorShape, Vec2 } from '../core/types'
import { docWith } from '../features/walls/testDocs'
import { isMesh, mountScene, type Rig } from '../features/walls/testRig'
import { GroupGhost } from './GroupGhost'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const floor = (id: string, nodes: Vec2[], extra: Partial<FloorShape> = {}): FloorShape => ({ id, levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('paving'), height: 0.6, sideFinish: DEFAULT_FINISH.wall(), smoothBlend: true, roundness: 1, ...extra })

let rig: Rig
afterEach(async () => {
  await rig?.unmount()
})

describe('the group ghost of a blended floor', () => {
  it('traces its rounded shape where it lands, placed once', async () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4))
    useHouse.getState().load(doc)
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'floor', id: 'b' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} replaces />)
    const plates = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 5)
    // An arc of radius 1 at each corner, in steps of at most 3 degrees: far more than its 4 edges.
    expect(plates.length).toBeGreaterThan(20)
    const box = plates.reduce((all, plate) => all.union(new Box3().setFromObject(plate)), new Box3())
    expect(box.min.x).toBeCloseTo(10 - 0.04, 1)
    expect(box.max.x).toBeCloseTo(14 + 0.04, 1)
    expect(box.min.z).toBeCloseTo(6 - 0.04, 1)
    expect(box.max.z).toBeCloseTo(10 + 0.04, 1)
  })

  it('with Smooth blend off, traces its 4 edges as before', async () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4), { smoothBlend: undefined })
    useHouse.getState().load(doc)
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'floor', id: 'b' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} replaces />)
    expect(rig.find(isMesh).filter((mesh) => mesh.renderOrder === 5)).toHaveLength(4)
  })
})
