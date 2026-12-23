// v21: the fixtures' light pool (SPEC v21 L5, L8): eight point lights made once with New's lighting, whatever the house
// shows; none in Classic, Plan or Elevation.
import { act, createRef } from 'react'
import { PointLight, Texture, WebGLRenderTarget, type Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import { DEFAULT_HOUR, useSunSettings } from '../../core/sunSettings'
import type { Furniture, FurnitureKind, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { FIXTURE_INTENSITY, LIGHT_COLOR } from '../../features/furniture/lights'
import { flatRoof, p } from '../../features/shapes/knife/testFloors'
import { docWith } from '../../features/walls/testDocs'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { Lighting } from './Lighting'
import { LIGHT_POOL, REASSIGNED_BY_VIEW } from './LightPool'

// As Lighting.test: no PMREM and no canvas in the test run.
vi.mock('./environment', () => ({
  createEnvironmentBuilder: () => ({
    build: () => {
      const target = new WebGLRenderTarget(1, 1)
      target.texture = new Texture()
      return target
    },
    dispose: () => {},
  }),
}))
vi.mock('../Backdrop', async () => {
  const { Texture } = await import('three')
  const backdrop = new Texture()
  return { Backdrop: () => <primitive attach="background" object={backdrop} /> }
})

let rig: RigRoot

function house(...kinds: FurnitureKind[]): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ ...doc.levels[0], id: 'upper' })
  kinds.forEach((kind, i) => {
    const piece: Furniture = { ...newFurniture(kind, { x: i, z: 0 }, 'ground'), id: kind + i }
    doc.furniture[piece.id] = piece
  })
  return doc
}

beforeEach(async () => {
  useUI.setState({ cameraMode: 'orbit', activeLevelId: 'ground', cutaway: 'up' })
  useLookStore.setState({ look: 'new' })
  useHouse.getState().load(house('ceiling-light'))
  rig = await mountRig(<Lighting content={createRef<Group>()} />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit', activeLevelId: 'ground', cutaway: 'up' })
  useHouse.getState().load(emptyDoc())
})

const pool = (): PointLight[] => {
  const found: PointLight[] = []
  rig.state().scene.traverse((o) => {
    if (o instanceof PointLight) found.push(o)
  })
  return found
}
const lit = () => pool().filter((light) => light.intensity > 0)

describe('the light pool', () => {
  it('is eight warm, unshadowed point lights at scene level in New', () => {
    const lights = pool()
    expect(lights).toHaveLength(LIGHT_POOL)
    expect(LIGHT_POOL).toBe(8)
    for (const light of lights) {
      expect(light.color.getHexString()).toBe(LIGHT_COLOR.slice(1))
      expect(light.decay).toBe(2)
      expect(light.distance).toBe(6)
      expect(light.castShadow).toBe(false)
      expect(light.visible).toBe(true)
      expect(light.parent).toBe(rig.state().scene)
    }
  })

  it('lights the fixture shown, at its intensity, and leaves the rest at 0', async () => {
    await rig.run(0.1)
    expect(lit()).toHaveLength(1)
    expect(lit()[0].intensity).toBe(FIXTURE_INTENSITY['ceiling-light'])
    expect(lit()[0].position.y).toBeCloseTo(useHouse.getState().doc.levels[0].height - 0.13, 6)
  })

  it('keeps the same eight lights as fixtures come and go, hide, and the level and cutaway change', async () => {
    const before = pool().map((light) => light.uuid)
    const same = () => expect(pool().map((light) => light.uuid)).toEqual(before)
    await act(async () => useHouse.getState().load(house('ceiling-light', 'pendant', 'floor-lamp')))
    await rig.run(0.1)
    same()
    expect(lit()).toHaveLength(3)
    // more fixtures than lights: still eight, all of them lit
    await act(async () => useHouse.getState().load(house(...Array.from({ length: 12 }, () => 'table-lamp' as const))))
    await rig.run(0.1)
    same()
    expect(lit()).toHaveLength(8)
    const doc = structuredClone(useHouse.getState().doc)
    for (const piece of Object.values(doc.furniture)) piece.hidden = true
    await act(async () => useHouse.getState().load(doc))
    await rig.run(0.1)
    same()
    expect(lit()).toHaveLength(0)
    await act(async () => useUI.setState({ activeLevelId: 'upper' }))
    await act(async () => useUI.setState({ cutaway: 'down' }))
    await rig.run(0.1)
    same()
  })

  it('at night lights a roofed room without a lamp too, and puts it out by day (SPEC v51 rule 8)', async () => {
    const doc = docWith({ n: [0, 0, 5, 0], e: [5, 0, 5, 4], s: [5, 4, 0, 4], w: [0, 4, 0, 0] })
    doc.roofs.r = flatRoof('r', [p(0, 0), p(5, 0), p(5, 4), p(0, 4)])
    const before = pool().map((light) => light.uuid)
    await act(async () => useHouse.getState().load(doc))
    await rig.run(0.1)
    expect(lit()).toHaveLength(0)
    await act(async () => useSunSettings.getState().setHour(22))
    await rig.run(0.1)
    expect(lit()).toHaveLength(1)
    expect(lit()[0].distance).toBeLessThan(4.5)
    // a lamp of its own takes its place, and reaches as far as a lamp does
    await act(async () => useHouse.getState().commit('Lamp', (draft) => void (draft.furniture.l = { ...newFurniture('floor-lamp', { x: 1, z: 1 }, 'ground'), id: 'l' })))
    await rig.run(0.1)
    expect(lit().map((light) => [light.intensity, light.distance])).toEqual([[FIXTURE_INTENSITY['floor-lamp'], 6]])
    await act(async () => useSunSettings.setState({ hour: DEFAULT_HOUR }))
    expect(pool().map((light) => light.uuid)).toEqual(before)
  })

  it('marks a light that the walker moving gave another fixture, and not one a change of the fixtures moved (v29: for DDGI)', async () => {
    await act(async () => useHouse.getState().load(house(...Array.from({ length: 12 }, () => 'table-lamp' as const))))
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    const at = () => lit().map((light) => Math.round(light.position.x)).sort((a, b) => a - b)
    const marked = () => pool().filter((light) => light.userData[REASSIGNED_BY_VIEW] === true)
    rig.state().camera.position.set(-5, 1.6, 0)
    await rig.run(0.5)
    expect(at()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(marked()).toHaveLength(0)
    // Walked past them: the four farthest go to the four fixtures now nearest.
    rig.state().camera.position.set(20, 1.6, 0)
    // Frame by frame up to the next ranking (the marks last until the one after).
    for (let i = 0; i < 30 && at()[0] === 0; i++) await rig.run(1 / 60)
    expect(at()).toEqual([4, 5, 6, 7, 8, 9, 10, 11])
    expect(marked().map((light) => Math.round(light.position.x)).sort((a, b) => a - b)).toEqual([8, 9, 10, 11])
    // The next ranking moves nothing: no marks.
    await rig.run(0.3)
    expect(marked()).toHaveLength(0)
    // The nearest fixture hidden: its light goes to the next one, and that is a lamp switched, not marked.
    const doc = structuredClone(useHouse.getState().doc)
    doc.furniture['table-lamp11'].hidden = true
    await act(async () => useHouse.getState().load(doc))
    await rig.run(0.1)
    expect(at()).toEqual([3, 4, 5, 6, 7, 8, 9, 10])
    expect(marked()).toHaveLength(0)
  })

  it('is not there in Classic, nor in Plan or Elevation with New chosen', async () => {
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(pool()).toHaveLength(0)
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(pool()).toHaveLength(LIGHT_POOL)
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    expect(pool()).toHaveLength(0)
    await act(async () => useUI.setState({ cameraMode: 'elevation' }))
    expect(pool()).toHaveLength(0)
  })
})
