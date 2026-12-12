// v14 (SPEC rule 7): in Plan the cut top of each active-level wall is a flat fill in the section colour; out of
// Plan the walls draw exactly as before, and in Plan no roof is drawn.
import { act } from 'react'
import { Color, Material, MeshBasicMaterial, Texture, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAN_CUT_HEIGHT, PLAN_SECTION_COLOR } from '../../core/constants'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { referenceHouses } from '../../dev/referenceHouses'
import { RoofMeshes } from '../roofs/RoofMeshes'
import { docWith } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

vi.mock('../floors/textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, selection: null, selected: [], activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit', viewing: null })
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

const SECTION = new Color(PLAN_SECTION_COLOR)
const isSection = (material: Material) => material instanceof MeshBasicMaterial && material.color.equals(SECTION)
const materials = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])
const wallMeshes = () => rig.find(isMesh).filter((mesh) => materials(mesh).length > 0)
const sectionMeshes = () => wallMeshes().filter((mesh) => materials(mesh).some(isSection))

describe('the plan section', () => {
  it('colours only the top face of a straight wall cut by Plan', async () => {
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    useUI.setState({ cameraMode: 'plan' })
    rig = await mountScene(<WallMeshes />)
    const [box] = sectionMeshes()
    // BoxGeometry's faces: +x, -x, +y (the top), -y, +z, -z.
    expect(materials(box).map(isSection)).toEqual([false, false, true, false, false, false])
    expect(worldBox(box).max.y).toBeCloseTo(PLAN_CUT_HEIGHT)
  })

  it('caps a curved wall with a flat fill at the cut, which takes no rays', async () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.bulge = 1
    useHouse.getState().load(doc)
    useUI.setState({ cameraMode: 'plan' })
    rig = await mountScene(<WallMeshes />)
    const caps = rig.find(isMesh).filter((mesh) => mesh.material instanceof MeshBasicMaterial && isSection(mesh.material))
    expect(caps).toHaveLength(1)
    const box = worldBox(caps[0])
    expect(box.min.y).toBeCloseTo(PLAN_CUT_HEIGHT)
    expect(box.max.y).toBeCloseTo(PLAN_CUT_HEIGHT)
    const hits: unknown[] = []
    caps[0].raycast(undefined as never, hits as never)
    expect(hits).toEqual([])
  })

  it('is not drawn by the cutaway, out of Plan', async () => {
    useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
    useUI.setState({ cutaway: 'down' })
    rig = await mountScene(<WallMeshes />)
    expect(sectionMeshes()).toEqual([])
  })
})

/** What the walls draw: each mesh's place, size and materials, by the wall it belongs to. */
function drawing(): string[] {
  return rig
    .find(isMesh)
    .map((mesh) => {
      const box = worldBox(mesh)
      const tag = pickOf(mesh)
      const id = tag && 'selection' in tag ? tag.selection.id : '-'
      const kinds = materials(mesh).map((material) => material.type)
      const fixed = (v: number) => v.toFixed(4)
      return `${id} ${[box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(fixed).join(',')} ${kinds.join('/')}`
    })
    .sort()
}

describe('the reference houses out of Plan', () => {
  it.each(Object.keys(referenceHouses()))('%s draws the same walls after a visit to Plan', async (name) => {
    useHouse.getState().load(referenceHouses()[name])
    rig = await mountScene(<WallMeshes />)
    const before = drawing()
    expect(sectionMeshes()).toEqual([])
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    expect(drawing()).not.toEqual(before)
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    expect(drawing()).toEqual(before)
  })
})

describe('roofs in Plan', () => {
  it('are not drawn, and come back on leaving', async () => {
    useHouse.getState().load(referenceHouses().cottage)
    rig = await mountScene(<RoofMeshes />)
    const roofs = () => rig.find(isMesh).filter((mesh) => pickOf(mesh)).length
    const shown = roofs()
    expect(shown).toBeGreaterThan(0)
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    expect(roofs()).toBe(0)
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    expect(roofs()).toBe(shown)
  })
})
