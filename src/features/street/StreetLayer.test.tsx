// The street in a real R3F scene (SPEC v23 S1, S2, v45 H7): drawn only with a context, as a few meshes, scenery, never
// picked.
import { CustomBlending, Mesh, OneFactor, Raycaster, Vector3, ZeroFactor, type MeshBasicMaterial, type MeshStandardMaterial, type Object3D } from 'three'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useClayStore } from '../../core/clay'
import { useLookStore } from '../../core/look'
import { useSunSettings } from '../../core/sunSettings'
import { useUI } from '../../core/ui'
import { NO_MARK } from '../../scene/atmosphere/glow'
import { UNTRACED } from '../../scene/gi/giSource'
import { houseBounds } from '../../scene/sky/sunLight'
import { referenceHouses } from '../../dev/referenceHouses'
import { stubCanvas } from '../finishes/canvasStub'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { CLAY, StreetLayer } from './StreetLayer'

let rig: Rig | null = null

const inScenery = (object: Object3D): boolean => {
  for (let at: Object3D | null = object; at; at = at.parent) if (at.userData.scenery) return true
  return false
}

/** v52: the garden trees are drawn one by one, after everything else of the neighbours: how many differs by street. */
const isTree = (m: Mesh) => m.material === PLANT_MATERIAL
const treesOf = (meshes: Mesh[]) => meshes.filter(isTree)
const built = (meshes: Mesh[]) => meshes.filter((m) => !isTree(m))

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

const sunAtStart = { day: useSunSettings.getState().day, hour: useSunSettings.getState().hour }

afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
  useLookStore.setState({ look: 'classic' })
  useSunSettings.setState(sunAtStart)
})

describe('StreetLayer', () => {
  it('draws nothing without a context', async () => {
    expect(await open(false)).toHaveLength(0)
  })

  it('draws the ground (4 bands), the carriageway, sidewalks, kerb, driveways, the houses in three meshes and the trees', async () => {
    const meshes = await open(true)
    expect(built(meshes)).toHaveLength(11)
    expect(treesOf(meshes).length).toBeGreaterThan(5)
    // the massing, the detail and the trees cast, the glass does not; of them only the massing is traced (SPEC v45 C10)
    const [massing, detail, glass] = built(meshes).slice(-3)
    expect(meshes.filter((m) => m.castShadow)).toEqual([massing, detail, ...treesOf(meshes)])
    expect(meshes.every((m) => m.receiveShadow)).toBe(true)
    expect(massing.userData[UNTRACED]).toBeUndefined()
    for (const m of [detail, glass, ...treesOf(meshes)]) expect(m.userData[UNTRACED]).toBe(true)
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
    const [massing, detail, glass] = built(meshes).slice(-3).map((m) => m.material as MeshStandardMaterial)
    for (const m of [massing, detail]) {
      expect(m.vertexColors).toBe(false)
      expect(`#${m.color.getHexString()}`).toBe(CLAY)
    }
    expect(glass.vertexColors).toBe(true)
    expect(PLANT_MATERIAL.vertexColors).toBe(true)
    expect(treesOf(meshes).length).toBeGreaterThan(5)
    useClayStore.setState({ clay: 'off' })
  })

  it('leaves the neighbours out of Elevation', async () => {
    useUI.setState({ cameraMode: 'elevation' })
    const meshes = await open(true)
    expect(meshes).toHaveLength(8)
    expect(meshes.some((m) => m.castShadow)).toBe(false)
  })

  it('in the New look by day, draws the neighbours\' flat ground shadows after the surfaces, and their massing and detail cast no real shadow (SPEC v45 E1, E6)', async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 15 })
    const meshes = await open(true)
    expect(built(meshes)).toHaveLength(12)
    const shadow = meshes[8]
    const material = shadow.material as MeshBasicMaterial
    expect(material.type).toBe('MeshBasicMaterial')
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.opacity).toBeGreaterThan(0)
    expect([shadow.castShadow, shadow.receiveShadow]).toEqual([false, false])
    expect(shadow.userData[UNTRACED]).toBe(true)
    expect(shadow.renderOrder).toBe(-1)
    const [massing, detail] = built(meshes).slice(-3)
    expect([massing.castShadow, detail.castShadow, ...treesOf(meshes).map((m) => m.castShadow)]).toEqual([false, false, ...treesOf(meshes).map(() => true)])
    // an edit of the house leaves the shadows as they are (built from the street and the sun only)
    const geometry = shadow.geometry
    const drawn = meshes.map((m) => m.geometry)
    await act(async () => {
      useHouse.getState().commit('Wall', (draft) => {
        draft.walls.w9 = { id: 'w9', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 3, z: 0 }, thickness: 0.2, height: 2.7 } as never
      })
    })
    expect(useHouse.getState().doc.walls.w9).toBeDefined()
    // nor the street: every mesh keeps its geometry (SPEC v23 S1, the doc cloned by the commit notwithstanding)
    rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)).forEach((m, i) => expect(m.geometry, `mesh ${i}`).toBe(drawn[i]))
    expect(meshes[8].geometry).toBe(geometry)
  })

  const flat = (meshes: Mesh[]) => meshes.filter((m) => (m.material as MeshBasicMaterial).type === 'MeshBasicMaterial')
  /** the ground's own shadows: the only see-through ones that only darken */
  const shadows = (meshes: Mesh[]) => flat(meshes).filter((m) => (m.material as MeshBasicMaterial).opacity < 1)

  it("in the New look at night, draws the moon's ground shadows, the lit windows, the lamps and their light (SPEC v51 rule 7)", async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0 })
    const meshes = await open(true)
    expect(built(meshes)).toHaveLength(17)
    expect(shadows(meshes)).toHaveLength(1)
    const lit = flat(meshes).filter((m) => !shadows(meshes).includes(m))
    // the windows, the lamps, and their light on the street's ground, on our lawn and on the driveways
    expect(lit).toHaveLength(5)
    for (const mesh of lit) {
      expect([mesh.castShadow, mesh.receiveShadow, mesh.userData[UNTRACED]]).toEqual([false, false, true])
    }
    // v51: the windows and the lamps are marked to glow (scene/atmosphere/glow.ts), their light on the ground is not.
    const marks = lit.map((m) => m.material as MeshBasicMaterial).map(({ blending, blendSrcAlpha, blendDstAlpha, opacity }) => ({ blending, blendSrcAlpha, blendDstAlpha, opacity }))
    const mark = { blending: CustomBlending, blendSrcAlpha: OneFactor }
    expect(marks).toHaveLength(5)
    expect(marks).toContainEqual({ ...mark, blendDstAlpha: OneFactor, opacity: 1 })
    expect(marks).toContainEqual({ ...mark, blendDstAlpha: ZeroFactor, opacity: 2 })
    expect(marks.filter((one) => one.blendSrcAlpha === ZeroFactor)).toEqual([1, 2, 3].map(() => ({ blending: CustomBlending, ...NO_MARK, opacity: 1 })))
    // The moon stands still: the next quarter hour leaves its shadows, and everything lit, as they are.
    const drawn = flat(meshes).map((m) => m.geometry)
    await act(async () => useSunSettings.getState().setHour(0.25))
    expect(flat(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o))).map((m) => m.geometry)).toEqual(drawn)
  })

  it("lights our own lawn at its very height, and round the holes its sunken floors make, with the street's light left as it is", async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0 })
    const grounds = (meshes: Mesh[]) => flat(meshes).filter((m) => (m.material as MeshBasicMaterial).map)
    const whole = grounds(await open(true))
    const heights = (mesh: Mesh) => new Set(Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) => mesh.geometry.getAttribute('position').getY(i)))
    expect(heights(whole[1])).toEqual(new Set([0]))
    const [x, z] = [-9, -9]
    const over = (mesh: Mesh) => new Raycaster(new Vector3(x + 0.7, 5, z + 0.3), new Vector3(0, -1, 0)).intersectObject(new Mesh(mesh.geometry), false).filter((hit) => Math.abs(hit.point.y) < 1e-6).length
    expect(over(whole[1])).toBe(1)
    await act(async () => {
      useHouse.getState().commit('Floor', (draft) => {
        const nodes = [{ x: x - 1, z: z - 1 }, { x: x + 1, z: z - 1 }, { x: x + 1, z: z + 1 }, { x: x - 1, z: z + 1 }]
        const { finish, sideFinish } = Object.values(referenceHouses()['split-house'].floors)[0]
        draft.floors.f = { id: 'f', levelId: 'ground', nodes, height: -0.5, finish, sideFinish }
      })
    })
    const holed = grounds(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)))
    expect(over(holed[1])).toBe(0)
    expect([holed[0].geometry, holed[2].geometry]).toEqual([whole[0].geometry, whole[2].geometry])
  })

  it('under cloud, draws no ground shadows, by day or at night, and lights the street all the same', async () => {
    useLookStore.setState({ look: 'new' })
    useSunSettings.setState({ day: 172, hour: 0, weather: 'overcast' })
    const night = await open(true)
    expect(shadows(night)).toHaveLength(0)
    expect(flat(night)).toHaveLength(5)
    await act(async () => useSunSettings.setState({ hour: 13 }))
    expect(flat(rig!.find((o): o is Mesh => isMesh(o) && inScenery(o)))).toHaveLength(0)
    useSunSettings.setState({ weather: 'clear' })
  })
})
