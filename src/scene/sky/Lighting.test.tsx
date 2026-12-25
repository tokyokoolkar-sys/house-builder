// The look switches the light (SPEC v21 21c, C7): New's sun and environment, and Classic's lights back, environment null.
import { act, createRef } from 'react'
import { DirectionalLight, HemisphereLight, Texture, WebGLRenderTarget, type Color, type Group, type Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBounceStore } from '../../core/bounce'
import { emptyDoc } from '../../core/doc'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { flatRoof, p } from '../../features/shapes/knife/testFloors'
import { docWith } from '../../features/walls/testDocs'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { HEMI_INTENSITY } from '../Lights'
import { START_WALK, useWalk } from '../walk/walkStore'
import { createEnvironmentBuilder } from './environment'
import { Lighting } from './Lighting'
import { WEBGPU_SKY } from './skyGPU'
import { ENV_INTENSITY, ENV_INTENSITY_ROOM, ROOM_SKY, skyOf } from './sunLight'
import { SunSky } from './SunSky'

// The test renderer draws nothing, so PMREM cannot run: a stand-in map, counted.
const built: WebGLRenderTarget[] = []
const skies: number[][] = []
vi.mock('./environment', () => ({
  createEnvironmentBuilder: () => ({
    build: (_toSun: Vector3, _daylight: number, sky: Color) => {
      skies.push(sky.toArray())
      const target = new WebGLRenderTarget(1, 1)
      target.texture = new Texture()
      built.push(target)
      return target
    },
    dispose: () => {},
  }),
}))

// Classic's backdrop draws on a canvas, which the test run has none of: the same attach, with a plain texture.
vi.mock('../Backdrop', async () => {
  const { Texture } = await import('three')
  const backdrop = new Texture()
  return { Backdrop: () => <primitive attach="background" object={backdrop} /> }
})

let rig: RigRoot

beforeEach(async () => {
  built.length = 0
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
  rig = await mountRig(<Lighting content={createRef<Group>()} />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
})

const lights = () => {
  const found: { hemi: HemisphereLight[]; sun: DirectionalLight[] } = { hemi: [], sun: [] }
  rig.state().scene.traverse((o) => {
    if (o instanceof HemisphereLight) found.hemi.push(o)
    if (o instanceof DirectionalLight) found.sun.push(o)
  })
  return found
}
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
const setLook = async (look: 'classic' | 'new') => {
  await act(async () => useLookStore.setState({ look }))
  await settle()
}

describe('the lighting', () => {
  it("is Classic's in Classic: its fixed sun and fill, a backdrop, no environment", () => {
    const { hemi, sun } = lights()
    expect(hemi).toHaveLength(1)
    expect(hemi[0].intensity).toBe(HEMI_INTENSITY)
    expect(sun).toHaveLength(1)
    expect(sun[0].intensity).toBe(2.5)
    expect(sun[0].position.toArray()).toEqual([-17, 17, 11])
    expect(rig.state().scene.environment).toBeNull()
    expect(rig.state().scene.background).toBeInstanceOf(Texture)
  })

  it('takes the sky and an environment in New, and gives Classic back after, environment null', async () => {
    await setLook('new')
    const scene = rig.state().scene
    expect(built.length).toBeGreaterThan(0)
    expect(scene.environment).toBe(built.at(-1)!.texture)
    expect(scene.environmentIntensity).toBe(ENV_INTENSITY)
    expect(scene.background).toBeNull()
    // v53: the sun, then the light that holds the street's shadow and gives none
    expect(lights().sun.map((light) => [light.castShadow, light.intensity > 0])).toEqual([[true, true], [true, false]])

    await setLook('classic')
    expect(scene.environment).toBeNull()
    expect(scene.environmentIntensity).toBe(1)
    const { hemi, sun } = lights()
    expect(hemi).toHaveLength(1)
    expect(hemi[0].intensity).toBe(HEMI_INTENSITY)
    expect(sun[0].position.toArray()).toEqual([-17, 17, 11])
    expect(scene.background).toBeInstanceOf(Texture)
  })

  /** a roofed room round the origin, the lawn everywhere else */
  const room = () => {
    const doc = docWith({ n: [-3, -3, 3, -3], e: [3, -3, 3, 3], s: [3, 3, -3, 3], w: [-3, 3, -3, -3] })
    doc.roofs.r = flatRoof('r', [p(-3, -3), p(3, -3), p(3, 3), p(-3, 3)])
    return doc
  }
  const stand = (x: number) => useWalk.setState({ walker: { position: { x, y: 0, z: 0 }, yaw: 0, pitch: 0, falling: 0 } })
  const later = () => act(async () => new Promise((resolve) => setTimeout(resolve, 260)))
  /** the light as it stands: the map's sky, the reflections' strength and the fill's */
  const now = () => ({ sky: skies.at(-1)!, strength: rig.state().scene.environmentIntensity, fill: lights().hemi[0].intensity })
  /** Walk with the walker there, once the light has settled */
  const walkAt = async (x: number | null) => {
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    if (x !== null) await act(async () => stand(x))
    await rig.run(1)
    await later()
    return now()
  }

  describe("Walk's light (v54)", () => {
    beforeEach(async () => {
      useHouse.setState({ doc: room() })
      await setLook('new')
      await later()
    })
    afterEach(() => {
      useWalk.setState({ ...START_WALK })
      useBounceStore.setState({ bounce: 'off' })
      useHouse.setState({ doc: emptyDoc() })
    })

    it("is Orbit's on the lawn and before the walker stands anywhere, a room's in one, and Orbit's again on the way out", async () => {
      const orbit = now()
      expect(await walkAt(null)).toEqual(orbit)
      expect(await walkAt(10)).toEqual(orbit)
      const inside = await walkAt(0)
      expect(inside.strength).toBe(ENV_INTENSITY_ROOM)
      expect(inside.fill).toBeGreaterThan(orbit.fill * 1.5)
      inside.sky.forEach((c, i) => expect(c).toBeCloseTo(ROOM_SKY.toArray()[i], 9))
      expect(await walkAt(10)).toEqual(orbit)
      await walkAt(0)
      await act(async () => useUI.setState({ cameraMode: 'orbit' }))
      await later()
      expect(now()).toEqual(orbit)
    })

    it('goes from one to the other over some frames as the walker passes a door', async () => {
      const outside = await walkAt(10)
      const inside = await walkAt(0)
      await act(async () => stand(10))
      await rig.run(0.3)
      expect(now().fill).toBeLessThan(inside.fill)
      expect(now().fill).toBeGreaterThan(outside.fill)
      await rig.run(0.4)
      expect(now().fill).toBeCloseTo(outside.fill, 9)
    })

    it("goes with the walker in WebGL also with Bounced light's setting on, which WebGL does not have", async () => {
      useBounceStore.setState({ bounce: 'on' })
      const outside = await walkAt(10)
      expect((await walkAt(0)).sky).not.toEqual(outside.sky)
    })

    it("leaves the map the outdoors' where Bounced light runs, whose probes know the rooms: only the reflections follow the walker", async () => {
      await rig.unmount()
      rig = await mountRig(<SunSky content={createRef<Group>()} kit={{ ...WEBGPU_SKY, createEnvironmentBuilder }} />)
      useBounceStore.setState({ bounce: 'on' })
      const outside = await walkAt(10)
      const inside = await walkAt(0)
      expect(inside.sky).toEqual(outside.sky)
      expect(skyOf(rig.state().scene.environment)!.rooms.toArray()).toEqual(ROOM_SKY.toArray())
      expect([outside.strength, inside.strength]).toEqual([ENV_INTENSITY, ENV_INTENSITY_ROOM])
      await act(async () => useBounceStore.setState({ bounce: 'off' }))
      await later()
      now().sky.forEach((c, i) => expect(c).toBeCloseTo(ROOM_SKY.toArray()[i], 9))
    })
  })

  it('draws Classic in Plan whatever the look', async () => {
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    await setLook('new')
    expect(rig.state().scene.environment).toBeNull()
    expect(lights().sun[0].position.toArray()).toEqual([-17, 17, 11])
  })
})
