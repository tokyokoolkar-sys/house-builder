// The street in a real R3F scene (SPEC v23 S1, S2, v45 H7): drawn only with a context, as a few meshes, scenery, never
// picked.
import { Raycaster, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useClayStore } from '../../core/clay'
import { useUI } from '../../core/ui'
import { UNTRACED } from '../../scene/gi/giSource'
import { houseBounds } from '../../scene/sky/sunLight'
import { stubCanvas } from '../finishes/canvasStub'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { CLAY, StreetLayer } from './StreetLayer'

let rig: Rig | null = null

const inScenery = (object: Object3D): boolean => {
  for (let at: Object3D | null = object; at; at = at.parent) if (at.userData.scenery) return true
  return false
}

async function open(withContext: boolean) {
  const doc: HouseDoc = emptyDoc()
  if (withContext) doc.site = { ...doc.site, context: { streets: ['top', 'left'], seed: 9, wind: 270 } }
  useHouse.getState().load(doc)
  rig = await mountScene(<StreetLayer />)
  return rig.find((o): o is Mesh => isMesh(o) && inScenery(o))
}

beforeEach(() => {
  stubCanvas()
  useUI.setState({ cameraMode: 'orbit' })
})

afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

describe('StreetLayer', () => {
  it('draws nothing without a context', async () => {
    expect(await open(false)).toHaveLength(0)
  })

  it('draws the ground (4 bands), the carriageway, sidewalks, kerb, driveways, the houses in three meshes and the trees', async () => {
    const meshes = await open(true)
    expect(meshes).toHaveLength(12)
    // the massing, the detail and the trees cast, the glass does not; of them only the massing is traced (SPEC v45 C10)
    const [massing, detail, glass, trees] = meshes.slice(-4)
    expect(meshes.filter((m) => m.castShadow)).toEqual([massing, detail, trees])
    expect(meshes.every((m) => m.receiveShadow)).toBe(true)
    expect(massing.userData[UNTRACED]).toBeUndefined()
    for (const m of [detail, glass, trees]) expect(m.userData[UNTRACED]).toBe(true)
    // the ground and the road surfaces are traced
    for (const m of meshes.slice(0, 8)) expect(m.userData[UNTRACED]).toBeUndefined()
  })

  it('is never hit by a ray, and stays out of the shadow fit', async () => {
    const meshes = await open(true)
    const ray = new Raycaster(new Vector3(-30, 50, -30), new Vector3(0, -1, 0))
    for (const mesh of meshes) {
      const hits: never[] = []
      mesh.raycast(ray, hits)
      expect(hits).toHaveLength(0)
    }
    // the layer's group is the scenery mark houseBounds skips
    const group = meshes[0].parent!
    expect(group.userData.scenery).toBe(true)
    expect(meshes.every((m) => m.parent === group)).toBe(true)
    expect(houseBounds(group).isEmpty()).toBe(true)
  })

  it('with Clay on, draws the massing and the detail in one clay colour, the glass and the trees as they are (SPEC v45 D2)', async () => {
    useClayStore.setState({ clay: 'on' })
    const meshes = await open(true)
    const [massing, detail, glass, trees] = meshes.slice(-4).map((m) => m.material as MeshStandardMaterial)
    for (const m of [massing, detail]) {
      expect(m.vertexColors).toBe(false)
      expect(`#${m.color.getHexString()}`).toBe(CLAY)
    }
    expect(glass.vertexColors).toBe(true)
    expect(trees.vertexColors).toBe(true)
    useClayStore.setState({ clay: 'off' })
  })

  it('leaves the neighbours out of Elevation', async () => {
    useUI.setState({ cameraMode: 'elevation' })
    const meshes = await open(true)
    expect(meshes).toHaveLength(8)
    expect(meshes.some((m) => m.castShadow)).toBe(false)
  })
})
