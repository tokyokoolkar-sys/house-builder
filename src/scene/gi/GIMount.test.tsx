// The DDGI code is its own chunk, fetched only with WebGPU, ?ddgi=1 and the New look (SPEC v29 rule 1, stage 1).
import { act, createRef } from 'react'
import type { Group } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountRig } from '../camera/rigHarness'

const page = vi.hoisted(() => ({ renderer: 'webgl' as 'webgl' | 'webgpu', loads: 0 }))
vi.mock('../renderer', () => ({ rendererChoice: () => page.renderer }))
vi.mock('./DDGI', () => {
  page.loads++
  return { DDGI: () => null }
})

/** A page load with this renderer, address and look: GIMount and the stores as that page would have them. */
async function load(renderer: 'webgl' | 'webgpu', search: string, look: 'classic' | 'new') {
  page.renderer = renderer
  page.loads = 0
  vi.stubGlobal('location', { search })
  vi.resetModules()
  const { useLookStore } = await import('../../core/look')
  const { useUI } = await import('../../core/ui')
  useLookStore.setState({ look })
  useUI.setState({ cameraMode: 'orbit' })
  const { GIMount } = await import('./GIMount')
  return GIMount
}

async function mounted(renderer: 'webgl' | 'webgpu', search: string, look: 'classic' | 'new') {
  const GIMount = await load(renderer, search, look)
  const rig = await mountRig(<GIMount content={createRef<Group>()} />)
  // Let a lazy import settle, if one started.
  for (let i = 0; i < 5; i++) await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)))
  await rig.unmount()
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('GIMount', () => {
  it('fetches nothing when it is only imported', async () => {
    await load('webgpu', '?ddgi=1', 'new')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing on WebGL, even with ?ddgi=1 and the New look', async () => {
    await mounted('webgl', '?ddgi=1', 'new')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing on WebGPU without ?ddgi=1', async () => {
    await mounted('webgpu', '?renderer=webgpu', 'new')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing with the Classic look', async () => {
    await mounted('webgpu', '?ddgi=1', 'classic')
    expect(page.loads).toBe(0)
  })

  it('fetches the DDGI chunk on WebGPU with ?ddgi=1 and the New look', async () => {
    await mounted('webgpu', '?ddgi=1', 'new')
    expect(page.loads).toBe(1)
  })
})
