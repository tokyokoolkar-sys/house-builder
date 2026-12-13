// The street in a real R3F scene (SPEC v23 S1, S2): drawn only with a context, as a few meshes, scenery, never picked.
import { Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseBounds } from '../../scene/sky/sunLight'
import { stubCanvas } from '../finishes/canvasStub'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { StreetLayer } from './StreetLayer'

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

  it('draws the ground (4 bands), the pavements, the carriageways and every neighbour in one mesh', async () => {
    const meshes = await open(true)
    expect(meshes).toHaveLength(7)
    const clay = meshes.filter((m) => m.castShadow)
    expect(clay).toHaveLength(1)
    expect(clay[0].receiveShadow).toBe(true)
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

  it('leaves the neighbours out of Elevation', async () => {
    useUI.setState({ cameraMode: 'elevation' })
    const meshes = await open(true)
    expect(meshes).toHaveLength(6)
    expect(meshes.some((m) => m.castShadow)).toBe(false)
  })
})
