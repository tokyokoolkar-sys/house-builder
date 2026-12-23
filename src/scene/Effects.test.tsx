// What the look changes in the WebGL effects (SPEC v50 rules 2 and 3): Classic draws as it did.
import { act, type ReactNode } from 'react'
import { PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EffectPass } from 'postprocessing'
import { useAtmosphereStore } from '../core/atmosphere'
import { useLookStore } from '../core/look'
import { useUI } from '../core/ui'
import { GlowEffect, HazeEffect } from './atmosphere/atmosphereGL'
import { mountRig, type RigRoot } from './camera/rigHarness'

// The test renderer has no WebGL for a composer: stand-ins that note what they were given, and each composer made.
const drawn = new Map<string, Record<string, unknown>>()
let composers = 0
vi.mock('@react-three/postprocessing', async () => {
  const { useEffect } = await import('react')
  const stand = (name: string) =>
    function StandIn(props: Record<string, unknown>) {
      useEffect(() => {
        drawn.set(name, props)
        return () => void drawn.delete(name)
      })
      return null
    }
  return {
    EffectComposer: function Composer({ children }: { children: ReactNode }) {
      useEffect(() => void composers++, [])
      return <>{children}</>
    },
    N8AO: stand('N8AO'),
    Noise: stand('Noise'),
    DepthOfField: stand('DepthOfField'),
    Outline: stand('Outline'),
    ToneMapping: stand('ToneMapping'),
  }
})
vi.mock('./highlight/HoverTracker', () => ({ HoverTracker: () => null }))
vi.mock('./highlight/OutlineSelection', () => ({ OutlineSelection: () => null }))

const { Effects } = await import('./Effects')

let rig: RigRoot
beforeEach(async () => {
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'classic' })
  rig = await mountRig(<Effects />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit', focusBlur: false })
  useAtmosphereStore.setState({ atmosphere: 'off' })
})

/** the haze and the glow the composer was given, as the canvas holds them */
const air = () => (rig.state().scene as unknown as { __r3f: { children: { object: unknown }[] } }).__r3f.children.map(({ object }) => object).filter((object) => object instanceof HazeEffect || object instanceof GlowEffect || object instanceof EffectPass)

describe('the WebGL effects', () => {
  it("keep Classic's grain and draw no occlusion in Classic", () => {
    expect(drawn.get('Noise')).toMatchObject({ opacity: 0.4 })
    expect(drawn.has('N8AO')).toBe(false)
  })

  it('darken the corners and lighten the grain in New, and give Classic back after', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(drawn.get('Noise')).toMatchObject({ opacity: 0.08 })
    expect(drawn.get('N8AO')).toMatchObject({ aoRadius: 1 })
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(drawn.get('Noise')).toMatchObject({ opacity: 0.4 })
    expect(drawn.has('N8AO')).toBe(false)
  })

  it('darken the corners less in Walk', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    const outside = drawn.get('N8AO')!.intensity as number
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect(drawn.get('N8AO')).toMatchObject({ aoRadius: 0.6 })
    expect(drawn.get('N8AO')!.intensity as number).toBeLessThan(outside)
  })

  it('build a new composer for a new look: a live one loses its depth when an effect goes', async () => {
    const before = composers
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(composers).toBe(before + 1)
    // Walk changes numbers only.
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    expect(composers).toBe(before + 1)
    await act(async () => useUI.setState({ cameraMode: 'orbit' }))
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(composers).toBe(before + 2)
  })

  it("draw see-through things once, not twice more for the occlusion, and free the pass's largest texture with it", async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    const told = drawn.get('N8AO')!.ref as (pass: unknown) => () => void
    const dispose = vi.fn()
    const pass = { autoDetectTransparency: true, configuration: { transparencyAware: true }, depthMipAtlas: { target: { dispose } } }
    const free = told(pass)
    expect(pass).toMatchObject({ autoDetectTransparency: false, configuration: { transparencyAware: false } })
    expect(dispose).not.toHaveBeenCalled()
    free()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('draw the haze, then the glow, in New with Atmosphere on, and nothing of either in Classic (SPEC v51 rule 11)', async () => {
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'on' }))
    expect(air()).toEqual([])
    await act(async () => useLookStore.setState({ look: 'new' }))
    expect(air().map((one) => (one as object).constructor)).toEqual([HazeEffect, GlowEffect])
    const before = composers
    await act(async () => useAtmosphereStore.setState({ atmosphere: 'off' }))
    expect(air()).toEqual([])
    expect(composers).toBe(before + 1)
  })

  it('draw the haze as a pass of its own under the focus blur, which reads the picture the pass before it left', async () => {
    useAtmosphereStore.setState({ atmosphere: 'on' })
    await act(async () => useLookStore.setState({ look: 'new' }))
    await act(async () => useUI.setState({ focusBlur: true }))
    expect(air().map((one) => (one as object).constructor)).toEqual([EffectPass, GlowEffect])
  })

  it('gather the glow in the turn of the haze, before a pass cuts its marks, and see from the camera as it was drawn', () => {
    const glow = new GlowEffect()
    const gather = vi.spyOn(glow, 'gather').mockImplementation(() => {})
    const camera = new PerspectiveCamera(50, 1.5, 0.1, 100)
    const haze = new HazeEffect(glow, camera)
    camera.position.set(4, 5, 6)
    camera.updateMatrixWorld()
    haze.update('renderer' as never, 'picture' as never)
    expect(gather).toHaveBeenCalledExactlyOnceWith('renderer', 'picture')
    expect(haze.uniforms.get('place')!.value).toEqual(camera.matrixWorld)
    glow.update()
    expect(gather).toHaveBeenCalledOnce()
  })

  it('draw no occlusion in Plan and Elevation, which are Classic', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    for (const cameraMode of ['plan', 'elevation'] as const) {
      await act(async () => useUI.setState({ cameraMode }))
      expect(drawn.has('N8AO')).toBe(false)
      expect(drawn.get('Noise')).toMatchObject({ opacity: 0.4 })
    }
  })
})
