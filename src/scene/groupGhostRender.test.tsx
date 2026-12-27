// v46 (SPEC v46 rule 26): the group ghost draws a blended floor's landed shape once placed, never placed twice.
import { Box3, type MeshBasicMaterial, type MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { COLOR_INVALID } from '../core/constants'
import { DEFAULT_FINISH } from '../core/finishes'
import { extractGroup } from '../core/group'
import { useHouse } from '../core/store'
import { stairRise } from '../core/levels'
import { placePoint, type Placement } from '../core/placement'
import { styledStair } from '../core/stairStyles'
import type { FloorShape, Railing, Selection, Stair, Vec2 } from '../core/types'
import { StairParts } from '../features/stairs/StairParts'
import { house } from '../features/voids/testDocs'
import { docWith } from '../features/walls/testDocs'
import { isMesh, mountScene, type Rig } from '../features/walls/testRig'
import { GroupGhost } from './GroupGhost'
import { useGhostMeshes } from './highlight/ghostMeshes'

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

describe('the group ghost of a stair and a railing (SPEC v55 rule 21)', () => {
  const stair: Stair = { id: 's', levelId: 'ground', at: { x: -1, z: 0 }, dir: 0, width: 1, bends: [{ steps: 8, turn: 'right' }], handrail: 'both', railing: true, finish: DEFAULT_FINISH.stair() }
  const railing: Railing = { id: 'r', levelId: 'ground', nodes: [{ x: 1, z: 2 }, { x: 3, z: 2 }], kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() }
  const clipOf = (picked: Stair, ...others: Selection[]) => {
    const doc = house()
    doc.stairs.s = picked
    doc.railings.r = railing
    useHouse.getState().load(doc)
    return extractGroup(useHouse.getState().doc, [{ kind: 'stair', id: 's' }, ...others]).clip
  }
  /** what is drawn, without the plane the pointer is read on */
  const parts = (own: Rig) => own.find(isMesh).filter((mesh) => !(mesh.material as MeshBasicMaterial).isMeshBasicMaterial)
  const boxOf = (own: Rig) => parts(own).reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
  const rounded = ({ min, max }: Box3) => [...min.toArray(), ...max.toArray()].map((v) => Number(v.toFixed(3)))

  it.each([
    ['Plain, slid', stair, { centre: { x: 0, z: 0 }, offset: { x: 5, z: 6 } }],
    ['White classic, slid', styledStair(stair, 'classic'), { centre: { x: 0, z: 0 }, offset: { x: 5, z: 6 } }],
    ['turned a quarter', stair, { centre: { x: 2, z: 1 }, angle: Math.PI / 2 }],
    ['mirrored', stair, { centre: { x: 2, z: 1 }, mirror: 'x' }],
  ] as [string, Stair, Placement][])('draws the stair where it lands: %s', async (_, picked, placement) => {
    rig = await mountScene(<GroupGhost clip={clipOf(picked)} placement={placement} invalid={false} />)
    const drawn = rounded(boxOf(rig))
    await rig.unmount()
    const dir = placement.angle ? 1 : placement.mirror ? 2 : 0
    const bends = placement.mirror ? [{ steps: 8, turn: 'left' as const }] : picked.bends
    rig = await mountScene(<StairParts stair={{ ...picked, at: placePoint(picked.at, placement), dir, bends }} height={stairRise(useHouse.getState().doc, picked)} base={0} look="ghost" />)
    expect(drawn).toEqual(rounded(boxOf(rig)))
  })

  it('draws the railing beside it, one light line round both, and lets go of the line', async () => {
    const clip = clipOf(stair, { kind: 'railing', id: 'r' })
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} />)
    const lined = useGhostMeshes.getState().meshes
    expect(lined).toHaveLength(parts(rig).length)
    const box = lined.reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
    expect(box.max.x).toBeGreaterThan(2.9)
    expect(box.max.z).toBeGreaterThan(8)
    await rig.unmount()
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })

  it.each([undefined, 'classic'] as const)('is red all over where it cannot stand, style %s', async (style) => {
    const clip = clipOf(style ? styledStair(stair, style) : stair, { kind: 'railing', id: 'r' })
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid />)
    const colours = new Set(parts(rig).map((mesh) => `#${(mesh.material as MeshStandardMaterial).color.getHexString()}`))
    expect([...colours]).toEqual([COLOR_INVALID])
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })

  it('slides without building the stair or the railing anew', async () => {
    const clip = clipOf(stair, { kind: 'railing', id: 'r' })
    const at = (x: number) => <GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x, z: 6 } }} invalid={false} />
    rig = await mountScene(at(0))
    const before = parts(rig).map((mesh) => mesh.geometry.uuid)
    const { x } = boxOf(rig).min
    await rig.render(at(1.5))
    expect(parts(rig).map((mesh) => mesh.geometry.uuid)).toEqual(before)
    expect(boxOf(rig).min.x).toBeCloseTo(x + 1.5, 6)
  })

  it('puts a handrail that sets itself on the sides open where it lands, the walls that come along counted', async () => {
    // Its first flight's left runs along the room's wall; alone in the open both its sides have a rail.
    const beside: Stair = { ...stair, at: { x: -2.3, z: -1.425 }, handrail: 'auto' }
    const count = async (placement: Placement, ...others: Selection[]) => {
      rig = await mountScene(<GroupGhost clip={clipOf(beside, ...others)} placement={placement} invalid={false} />)
      const { length } = useGhostMeshes.getState().meshes
      await rig.unmount()
      return length
    }
    const away = { centre: { x: 0, z: 0 }, offset: { x: 20, z: 20 } }
    const walls = Object.values(house().walls).filter((wall) => wall.levelId === 'ground').map((wall) => ({ kind: 'wall' as const, id: wall.id }))
    const here = await count({ centre: { x: 0, z: 0 } })
    expect(await count(away)).toBeGreaterThan(here)
    expect(await count(away, ...walls)).toBe(here)
  })
})
