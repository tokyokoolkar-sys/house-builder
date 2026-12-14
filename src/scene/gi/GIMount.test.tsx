// The DDGI code is its own chunk, fetched only with WebGPU, the New look drawn and Bounced light on (SPEC v29 rule 1).
import { act, createRef } from 'react'
import type { Group } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountRig } from '../camera/rigHarness'

const page = vi.hoisted(() => ({ renderer: 'webgl' as 'webgl' | 'webgpu', loads: 0, mounts: 0 }))
vi.mock('../renderer', () => ({ rendererChoice: () => page.renderer }))
vi.mock('./DDGI', () => {
  page.loads++
  return {
    DDGI: () => {
      page.mounts++
      return null
    },
  }
})

type Mode = 'orbit' | 'plan' | 'elevation'

/**
 * A page load with this renderer, address, look, camera mode and stored setting: GIMount and the stores as that page
 * would have them.
 */
async function load(renderer: 'webgl' | 'webgpu', search: string, look: 'classic' | 'new', mode: Mode = 'orbit', stored: string | null = null) {
  page.renderer = renderer
  page.loads = 0
  page.mounts = 0
  vi.stubGlobal('location', { search })
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} })
  vi.resetModules()
  const { useLookStore } = await import('../../core/look')
  const { useUI } = await import('../../core/ui')
  useLookStore.setState({ look })
  useUI.setState({ cameraMode: mode })
  const { GIMount } = await import('./GIMount')
  return GIMount
}

async function mounted(renderer: 'webgl' | 'webgpu', search: string, look: 'classic' | 'new', mode: Mode = 'orbit', stored: string | null = null) {
  const GIMount = await load(renderer, search, look, mode, stored)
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

  it('fetches nothing on WebGPU with Bounced light off (the default)', async () => {
    await mounted('webgpu', '?renderer=webgpu', 'new')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing when ?ddgi=0 turns a stored On off for the page load', async () => {
    await mounted('webgpu', '?ddgi=0', 'new', 'orbit', 'on')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing in Plan or Elevation, which draw Classic', async () => {
    await mounted('webgpu', '?ddgi=1', 'new', 'plan')
    expect(page.loads).toBe(0)
    await mounted('webgpu', '?ddgi=1', 'new', 'elevation')
    expect(page.loads).toBe(0)
  })

  it('fetches nothing with the Classic look', async () => {
    await mounted('webgpu', '?ddgi=1', 'classic')
    expect(page.loads).toBe(0)
  })

  it('fetches the DDGI chunk on WebGPU with ?ddgi=1 and the New look', async () => {
    await mounted('webgpu', '?ddgi=1', 'new')
    expect(page.loads).toBe(1)
    expect(page.mounts).toBeGreaterThan(0)
  })

  it('fetches the DDGI chunk on WebGPU with Bounced light stored On and the New look', async () => {
    await mounted('webgpu', '', 'new', 'orbit', 'on')
    expect(page.mounts).toBeGreaterThan(0)
  })
})
