// v29 DDGI (stage 2d): the probes follow the Bounced light setting and the look both ways, whatever React does. Off then
// On (or New, Classic, New) in one task never lets React unmount the view, so the stores' own changes must turn the
// system on again; turning off still happens in the same moment, and the view's unmount with the setting Off still lets
// the system go for good. GIMount is mounted as the page mounts it, with a stand-in system (no GPU).
import { act, createRef } from 'react'
import type { Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBounceStore } from '../../core/bounce'
import { useLookStore } from '../../core/look'
import { useUI } from '../../core/ui'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { GIMount } from './GIMount'

const made = vi.hoisted(() => {
  /** Stands in for DDGISystem: its setEnabled ignores a repeat and an On once freed, as the real one does. */
  class StubSystem {
    enabled = false
    disposed = false
    /** each change of enabled, in order */
    turns: boolean[] = []
    disposals = 0
    disposalsOnceOff = 0
    constructor() {
      made.systems.push(this)
    }
    setEnabled(on: boolean) {
      if (on === this.enabled || (on && this.disposed)) return
      this.enabled = on
      this.turns.push(on)
    }
    setSources() {}
    hook() {
      return { system: this }
    }
    frame() {}
    dispose() {
      this.disposed = true
      this.disposals++
    }
    disposeOnceOff() {
      this.setEnabled(false)
      this.disposed = true
      this.disposalsOnceOff++
    }
  }
  return { systems: [] as StubSystem[], StubSystem }
})
vi.mock('../renderer', () => ({ rendererChoice: () => 'webgpu' }))
vi.mock('./ddgiSystem', () => ({ DDGISystem: made.StubSystem }))
vi.mock('./inputHold', () => ({ trackInput: () => ({ held: () => false, stop: () => {} }) }))

type Page = { __ddgi?: { system: unknown } }
const page = () => (globalThis as unknown as { window: Page }).window

let rig: RigRoot | null = null

/** The page with Bounced light On and the New look drawn, the view mounted and its lazy chunk settled. */
async function engaged() {
  useBounceStore.setState({ bounce: 'on' })
  useLookStore.setState({ look: 'new' })
  useUI.setState({ cameraMode: 'orbit' })
  rig = await mountRig(<GIMount content={createRef<Group>()} />)
  await settle()
  const system = made.systems.at(-1)!
  expect(system.enabled).toBe(true)
  expect(page().__ddgi?.system).toBe(system)
  return system
}

/** Lets React render and a lazy import settle. */
async function settle() {
  for (let i = 0; i < 5; i++) await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)))
}

beforeEach(() => {
  vi.stubGlobal('window', {})
  made.systems.length = 0
})

afterEach(async () => {
  // Off, so the unmount frees the kept system and leaves no timer behind.
  useBounceStore.setState({ bounce: 'off' })
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

describe('DDGI follows the setting and the look', () => {
  it('Off then On in one task: the same system, on again, while React never unmounts the view', async () => {
    const system = await engaged()
    await act(async () => {
      useBounceStore.setState({ bounce: 'off' })
      expect(system.enabled).toBe(false)
      useBounceStore.setState({ bounce: 'on' })
    })
    await settle()
    expect(made.systems).toEqual([system])
    expect(system.enabled).toBe(true)
    expect(system.turns).toEqual([true, false, true])
    expect([system.disposals, system.disposalsOnceOff]).toEqual([0, 0])
    expect(page().__ddgi?.system).toBe(system)
  })

  it('New, Classic, New in one task (and Orbit, Plan, Orbit): the same system, on again', async () => {
    const system = await engaged()
    await act(async () => {
      useLookStore.setState({ look: 'classic' })
      expect(system.enabled).toBe(false)
      useLookStore.setState({ look: 'new' })
    })
    await settle()
    expect(system.enabled).toBe(true)
    await act(async () => {
      useUI.setState({ cameraMode: 'plan' })
      expect(system.enabled).toBe(false)
      useUI.setState({ cameraMode: 'orbit' })
    })
    await settle()
    expect(made.systems).toEqual([system])
    expect(system.enabled).toBe(true)
    expect(system.turns).toEqual([true, false, true, false, true])
    expect([system.disposals, system.disposalsOnceOff]).toEqual([0, 0])
  })

  it('a store change that leaves the setting and look as they were does nothing', async () => {
    const system = await engaged()
    useBounceStore.setState({ bounce: 'on' })
    useLookStore.setState({ look: 'new' })
    expect(system.turns).toEqual([true])
  })

  it('Off alone turns the system off at once, before React renders, and the unmount then frees it once', async () => {
    const system = await engaged()
    await act(async () => {
      useBounceStore.setState({ bounce: 'off' })
      expect(system.enabled).toBe(false)
      expect(system.disposalsOnceOff).toBe(0)
    })
    await settle()
    expect(system.enabled).toBe(false)
    expect([system.disposals, system.disposalsOnceOff]).toEqual([0, 1])
    expect(page().__ddgi).toBeUndefined()
    // On again: nothing was kept, so a new system; the freed one stays freed.
    await act(async () => useBounceStore.setState({ bounce: 'on' }))
    await settle()
    expect(made.systems).toHaveLength(2)
    const next = made.systems[1]
    expect(next.enabled).toBe(true)
    expect(page().__ddgi?.system).toBe(next)
    expect([system.enabled, system.disposalsOnceOff]).toEqual([false, 1])
  })

  it('Classic with the setting On keeps the system for a return to New; Off later frees it on the next unmount', async () => {
    const system = await engaged()
    await act(async () => useLookStore.setState({ look: 'classic' }))
    await settle()
    expect(system.enabled).toBe(false)
    expect([system.disposals, system.disposalsOnceOff]).toEqual([0, 0])
    await act(async () => useLookStore.setState({ look: 'new' }))
    await settle()
    expect(made.systems).toEqual([system])
    expect(system.enabled).toBe(true)
    await act(async () => useBounceStore.setState({ bounce: 'off' }))
    await settle()
    expect([system.enabled, system.disposalsOnceOff]).toEqual([false, 1])
  })
})
