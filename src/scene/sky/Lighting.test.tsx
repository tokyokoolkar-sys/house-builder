// The look switches the light (SPEC v21 21c, C7): New's sun and environment, and Classic's lights back, environment null.
import { act, createRef } from 'react'
import { DirectionalLight, HemisphereLight, Texture, WebGLRenderTarget, type Color, type Group, type Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLookStore } from '../../core/look'
import { useUI } from '../../core/ui'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { HEMI_INTENSITY } from '../Lights'
import { Lighting } from './Lighting'
import { ENV_INTENSITY, ENV_INTENSITY_WALK, skyLight } from './sunLight'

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

  it('holds the environment lower in Walk', async () => {
    await setLook('new')
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect(rig.state().scene.environmentIntensity).toBe(ENV_INTENSITY_WALK)
  })

  it("rebuilds the environment with Walk's sky on the way in, and with the outside's on the way out (v50)", async () => {
    await setLook('new')
    expect(skies.at(-1)).not.toEqual(skyLight(40, true).toArray())
    const outside = skies.at(-1)
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 260)))
    expect(skies.at(-1)).toEqual(skyLight(40, true).toArray())
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 260)))
    expect(skies.at(-1)).toEqual(outside)
  })

  it('draws Classic in Plan whatever the look', async () => {
    await act(async () => useUI.setState({ cameraMode: 'plan' }))
    await setLook('new')
    expect(rig.state().scene.environment).toBeNull()
    expect(lights().sun[0].position.toArray()).toEqual([-17, 17, 11])
  })
})
