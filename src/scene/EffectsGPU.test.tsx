// What the look changes in the WebGPU effects (SPEC v50 rules 2 to 4), as Effects.test.tsx has it for WebGL.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAtmosphereStore } from '../core/atmosphere'
import { useLookStore } from '../core/look'
import { useSunSettings } from '../core/sunSettings'
import { useUI } from '../core/ui'
import { mountRig, type RigRoot } from './camera/rigHarness'
import { stir, useRest } from './rest'

// There is no GPU here: the pipeline draws nothing, and what the occlusion and the grain are asked for is noted.
const grains: { value: number }[] = []
const occlusions: { walking: boolean | null; live: boolean }[] = []
vi.mock('three/webgpu', async (original) => ({
  ...(await original<object>()),
  RenderPipeline: class {
    outputColorTransform = true
    render() {}
    dispose() {}
  },
}))
vi.mock('./grainGPU', () => ({
  softLightGrain: (colour: unknown, strength: { value: number }) => {
    grains.push(strength)
    return colour
  },
}))
vi.mock('./occlusionGPU', async () => {
  const { float } = await import('three/tsl')
  return {
    occlusionNode: () => {
      const made = { walking: null as boolean | null, live: true }
      occlusions.push(made)
      return { node: float(1), setWalking: (walking: boolean) => void (made.walking = walking), dispose: () => void (made.live = false) }
    },
  }
})
const glows: { live: boolean }[] = []
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', async () => {
  const { vec3 } = await import('three/tsl')
  return {
    bloom: () => {
      const made = { live: true }
      glows.push(made)
      return Object.assign(vec3(0), { dispose: () => void (made.live = false) })
    },
  }
})
const rays: { live: boolean; asked: number[] }[] = []
vi.mock('./rays/raysGPU', async () => {
  const { vec3 } = await import('three/tsl')
  return {
    sunRays: () => {
      const made = { live: true, asked: [] as number[] }
      rays.push(made)
      return { node: vec3(0), update: (_: unknown, strength: number) => void made.asked.push(strength), dispose: () => void (made.live = false) }
    },
  }
})
vi.mock('./highlight/HoverTracker', () => ({ HoverTracker: () => null }))
vi.mock('./highlight/OutlineSelection', () => ({ OutlineSelection: () => null }))

const { EffectsGPU } = await import('./EffectsGPU')

/** the grain's strength in the picture drawn now */
async function grain(): Promise<number> {
  await act(async () => rig.state().advance(performance.now()))
  return grains.at(-1)!.value
}
const live = () => occlusions.filter((one) => one.live)

let rig: RigRoot
beforeEach(async () => {
  grains.length = 0
  occlusions.length = 0
  glows.length = 0
  rays.length = 0
  // The first draw's compile waits for frames, which Node has none of.
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
  stir()
  rig = await mountRig(<EffectsGPU />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
  useAtmosphereStore.setState({ atmosphere: 'off' })
  useSunSettings.getState().pickMood('noon')
  vi.unstubAllGlobals()
})

describe('the WebGPU effects', () => {
  it("keep Classic's grain and make no occlusion in Classic", async () => {
    expect(await grain()).toBeCloseTo(0.4)
    expect(occlusions).toHaveLength(0)
  })

  it('darken the corners and lighten the grain in New, and give Classic back after', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(await grain()).toBeCloseTo(0.08)
    expect(live()).toMatchObject([{ walking: false }])
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(await grain()).toBeCloseTo(0.4)
    expect(live()).toHaveLength(0)
  })

  it('glow in New with Atmosphere on alone, and free the glow when it goes (SPEC v51 rule 11)', async () => {
    const lit = () => glows.filter((one) => one.live).length
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'on' }))
    expect(lit()).toBe(0)
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(lit()).toBe(1)
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'off' }))
    expect(lit()).toBe(0)
  })

  it('show the sun rays in Walk alone, by day alone, with nothing rebuilt, and free them with Atmosphere (rules 11 and 12)', async () => {
    const asked = async () => {
      await act(async () => rig.state().advance(performance.now()))
      return rays.filter((one) => one.live).map((one) => one.asked.at(-1)!)
    }
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(await asked()).toEqual([])
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'on' }))
    expect(await asked()).toEqual([0])
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect((await asked())[0]).toBeGreaterThan(0)
    await act(async () => useSunSettings.getState().pickMood('night'))
    expect(await asked()).toEqual([0])
    expect(rays).toHaveLength(1)
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'off' }))
    expect(await asked()).toEqual([])
  })

  it('soften the grain while the page rests', async () => {
    useRest.setState({ resting: true })
    expect(await grain()).toBeLessThan(0.2)
    stir()
    expect(await grain()).toBeCloseTo(0.4)
  })

  it("use Walk's setting in Walk, with nothing rebuilt", async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    const made = occlusions.length
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect(live()).toMatchObject([{ walking: true }])
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    expect(live()).toMatchObject([{ walking: false }])
    expect(occlusions).toHaveLength(made)
  })
})
