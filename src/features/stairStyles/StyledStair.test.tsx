// v55 (SPEC v55 rules 14, 15 and 20): the styled stair and railing in the scene: what they are picked as, what stays out of the
// light's rays, and that another colour or a drag leaves every bar where it stands.
import { act } from 'react'
import { InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { setPartColor, stairFramePart } from '../../core/finishEdit'
import type { PartTag } from '../../core/pick'
import { styledRailing, styledStair, styledVoid } from '../../core/stairStyles'
import { stairPlan, stairPoint } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { HouseDoc, StairStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { UNTRACED } from '../../scene/gi/giSource'
import { unitDataOf } from '../../scene/gi/glass/unitData'
import { RailingMeshes } from '../railings/RailingMeshes'
import { StairMeshes } from '../stairs/StairMeshes'
import { useStairDrag } from '../stairs/stairDrag'
import { addWall, rect } from '../voids/testDocs'
import { mountScene, type Rig } from '../walls/testRig'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null }))
// Asked once for each time the house is asked what stands round a styled stair whose handrails are set by hand.
const asked = vi.hoisted(() => ({ count: 0 }))
vi.mock('../stairs/openSides', async (original) => {
  const real = await original<typeof import('../stairs/openSides')>()
  return {
    ...real,
    openSides: (...args: Parameters<typeof real.openSides>) => {
      asked.count++
      return real.openSides(...args)
    },
  }
})

let rig: Rig
afterEach(async () => {
  await rig.unmount()
  useStairDrag.setState({ drag: null })
})

function doc(style: StairStyle | undefined): HouseDoc {
  const doc = emptyDoc()
  const [ground] = doc.levels
  doc.levels = [ground, { id: 'l1', height: 3 }]
  const finish = { kind: 'wood', color: '#be9060' } as const
  const steel = { kind: 'metal', color: '#6e757d' } as const
  doc.stairs.s = styledStair({ id: 's', levelId: ground.id, at: { x: 0, z: 0 }, dir: 1, width: 1, handrail: 'both', railing: true, finish }, style)
  doc.railings.r = styledRailing({ id: 'r', levelId: ground.id, nodes: [{ x: 5, z: 0 }, { x: 7, z: 0 }], kind: 'bars', height: 1, finish: steel }, style)
  doc.voids.v = styledVoid({ id: 'v', levelId: 'l1', nodes: [{ x: -4, z: 0 }, { x: -2, z: 0 }, { x: -2, z: 2 }], railing: true, railingFinish: steel }, style)
  return doc
}
async function show(style: StairStyle | undefined) {
  useHouse.getState().load(doc(style))
  useUI.setState({ tool: 'select', activeLevelId: 'l1', selection: null })
  rig = await mountScene(
    <>
      <StairMeshes />
      <RailingMeshes />
    </>,
  )
}
const meshes = () => rig.find((o): o is Mesh => o instanceof Mesh && o.visible)
const instanced = () => rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)
/** Whether every instance has its size: one never placed is all zeros and is not seen. */
const placed = () =>
  instanced().every((mesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new Matrix4()
      mesh.getMatrixAt(i, matrix)
      return Math.abs(matrix.determinant()) > 0.5
    }).every(Boolean),
  )

describe('a styled stair in the scene', () => {
  it.each(['classic', 'steelWood', 'glass'] as const)('%s: another colour or an edit that cannot stand leaves every bar, pane and clamp in its place', async (style) => {
    await show(style)
    const count = instanced().length
    expect(count).toBeGreaterThan(0)
    expect(placed()).toBe(true)
    await act(async () => void setPartColor(stairFramePart('s'), '#123456'))
    expect(instanced()).toHaveLength(count)
    expect(placed()).toBe(true)
    expect(meshes().some(({ material }) => (material as MeshStandardMaterial).color.getHexString() === '123456')).toBe(true)
    const { doc } = useHouse.getState()
    await act(async () => useStairDrag.setState({ drag: { stair: { ...doc.stairs.s, at: { x: 1e3, z: 0 } }, start: { x: 0, y: 0 }, grip: { y: 0, offset: { x: 0, z: 0 } }, doc } }))
    expect(placed()).toBe(true)
    await act(async () => useStairDrag.setState({ drag: null }))
    expect(placed()).toBe(true)
  })

  // A number that is none, in one part of the merged mesh, made every ray hit it: from then on any click chose the stair.
  it.each(['classic', 'steelWood', 'glass', 'plaster'] as const)('%s: a ray far from it does not hit it, with an opening upstairs that ends 0.1 m before its head', async (style) => {
    const house = doc(style)
    // Up -z from (0, 0), its head 17 steps on.
    const head = 17 * 0.28
    const [x0, x1, z0, z1] = [0.5, 2, head - 1.6, head - 0.1]
    const { along } = stairPlan(house.stairs.s, 3).flights[0]
    const to = (f: number, s: number) => stairPoint(house.stairs.s, { f: f * along.f, s })
    house.voids.v = { ...house.voids.v, nodes: [to(z0, x0), to(z1, x0), to(z1, x1), to(z0, x1)] }
    const room = rect(-8, -8, 8, 8)
    for (const { id } of house.levels) room.forEach((a, i) => addWall(house, `${id}-${i}`, id, a, room[(i + 1) % 4]))
    useHouse.getState().load(house)
    useUI.setState({ tool: 'select', activeLevelId: 'l1', selection: null })
    rig = await mountScene(<StairMeshes />)
    const ray = new Raycaster(new Vector3(9, 20, 9), new Vector3(0, -1, 0))
    expect(meshes().filter((mesh) => mesh.userData.pick).flatMap((mesh) => ray.intersectObject(mesh, false))).toEqual([])
  })

  it('asks a changed house once what stands round it, for itself and the railing upstairs', async () => {
    await show('classic')
    asked.count = 0
    await act(async () => useHouse.getState().commit('paint', (draft) => void (draft.voids.v.railingFinish.color = '#ffffff')))
    expect(asked.count).toBe(1)
  })

  it('is its wood under the brush, or its frame, and nothing where it is glass', async () => {
    await show('glass')
    const tags = meshes().flatMap((mesh) => (mesh.userData.pick ? [mesh.userData.pick as PartTag] : []))
    const parts = new Set(tags.flatMap(({ part, parts }): unknown[] => [...(parts ?? [part])]))
    expect(parts).toEqual(new Set(['body', 'frame', null]))
  })

  it('shows the cut edges of its glass, which cast no shadow, are not in the light’s rays and are no pane of the traced glass', async () => {
    await show('glass')
    const edges = meshes().filter(({ material }) => (material as MeshStandardMaterial).color.getHexString() === 'b4ccc0')
    // The stair's and those of the railing on its own.
    expect(edges).toHaveLength(2)
    for (const edge of edges) {
      expect(edge.castShadow).toBe(false)
      // At half size the soft darkening met it at every other pixel.
      expect((edge.material as MeshStandardMaterial).depthWrite).toBe(false)
      expect(edge.userData[UNTRACED]).toBe(true)
      expect(unitDataOf(edge)).toBeUndefined()
    }
  })

  it('keeps its bars and handrails out of the light’s rays, and its steps and posts in', async () => {
    await show('classic')
    const thin = instanced().filter((mesh) => mesh.count > 8)
    expect(thin.length).toBeGreaterThan(0)
    for (const mesh of thin) expect(mesh.userData[UNTRACED]).toBe(true)
    expect(meshes().some((mesh) => !mesh.userData[UNTRACED])).toBe(true)
  })
})
