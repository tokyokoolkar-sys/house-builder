// What the look changes in the WebGL effects (SPEC v50 rules 2 and 3): Classic draws as it did.
import { act, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLookStore } from '../core/look'
import { useUI } from '../core/ui'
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
  useUI.setState({ cameraMode: 'orbit' })
})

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

  it('draw no occlusion in Plan and Elevation, which are Classic', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    for (const cameraMode of ['plan', 'elevation'] as const) {
      await act(async () => useUI.setState({ cameraMode }))
      expect(drawn.has('N8AO')).toBe(false)
      expect(drawn.get('Noise')).toMatchObject({ opacity: 0.4 })
    }
  })
})
