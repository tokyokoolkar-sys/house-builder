// v29 DDGI (stage 2d): the probes follow the Bounced light setting and the look both ways, whatever React does. Off then
// On (or New, Classic, New) in one task never lets React unmount the view, so the stores' own changes must turn the
// system on again; turning off still happens in the same moment, and the view's unmount with the setting Off still lets
// the system go for good. GIMount is mounted as the page mounts it, with a stand-in system (no GPU).
import { act, createRef } from 'react'
import type { Group } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBounceStore } from '../../core/bounce'
import { useLookStore } from '../../core/look'
import { startingTracedGlass, useTracedGlassStore } from '../../core/tracedGlass'
import { useUI } from '../../core/ui'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { still, STILL_MS, stir, useRest } from '../rest'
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
    /** v35: what attachGlass was handed, in order, and what the traced glass asked of the BVH */
    attached: { client: { dispose(): void } | null; layers: unknown }[] = []
    glassWanted = false
    engaged = false
    /** v51: what the page's rest asks of it */
    settled = false
    stalled = false
    traced = 0
    paused = 0
    constructor() {
      made.systems.push(this)
    }
    setEnabled(on: boolean) {
      if (on === this.enabled || (on && this.disposed)) return
      this.enabled = on
      this.turns.push(on)
    }
    setSources() {}
    attachGlass(client: { dispose(): void } | null, layers?: unknown) {
      this.attached.push({ client, layers })
    }
    setGlassWanted(on: boolean) {
      this.glassWanted = on
    }
    views() {
      return null
    }
    hook() {
      return { system: this }
    }
    frame() {
      this.traced++
    }
    pause() {
      this.paused++
    }
    dispose() {
      this.disposed = true
      this.disposals++
      this.attached.at(-1)?.client?.dispose()
    }
    disposeOnceOff() {
      this.setEnabled(false)
      this.disposed = true
      this.disposalsOnceOff++
      this.attached.at(-1)?.client?.dispose()
    }
  }
  return { systems: [] as StubSystem[], StubSystem }
})
vi.mock('../renderer', () => ({ rendererChoice: () => 'webgpu' }))
vi.mock('./ddgiSystem', () => ({ DDGISystem: made.StubSystem }))
vi.mock('./inputHold', () => ({ trackInput: () => ({ held: () => false, stop: () => {} }) }))

type Page = { __ddgi?: { system: unknown; glass?: { wanted: boolean; phase: string } } }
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

// The view's lazy chunk loaded once before the tests (it holds the traced glass's shader modules): each test's own
// lazy import then settles within settle().
beforeAll(async () => {
  await import('./DDGI')
})

beforeEach(() => {
  vi.stubGlobal('window', {})
  made.systems.length = 0
  useTracedGlassStore.setState({ tracedGlass: 'off' })
})

afterEach(async () => {
  // Off, so the unmount frees the kept system and leaves no timer behind.
  useBounceStore.setState({ bounce: 'off' })
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

describe('Bounced light and the resting page (SPEC v51 rule 2)', () => {
  const frame = (at: number) => act(async () => rig!.state().advance(at))

  it('keeps the page awake until its light has settled', async () => {
    const system = await engaged()
    stir(-STILL_MS)
    expect(still()).toBe(true)
    await frame(1)
    expect(still()).toBe(false)
    system.settled = true
    stir(-STILL_MS)
    await frame(2)
    expect(still()).toBe(true)
  })

  it('lets the page rest when the light cannot be traced, and looks on meanwhile', async () => {
    const system = await engaged()
    system.stalled = true
    stir(-STILL_MS)
    await frame(1)
    expect(still()).toBe(true)
    useRest.setState({ resting: true })
    const before = system.traced
    await frame(2)
    expect([system.traced - before, system.paused, useRest.getState().resting]).toEqual([1, 0, true])
    // it can again: awake until it has settled
    system.stalled = false
    await frame(3)
    expect(useRest.getState().resting).toBe(false)
  })

  it('keeps the page awake, and tracing, while the traced glass is on its way on', async () => {
    const system = await engaged()
    system.settled = true
    await act(async () => useTracedGlassStore.setState({ tracedGlass: 'on' }))
    expect(page().__ddgi!.glass!.phase).toBe('preparing')
    stir(-STILL_MS)
    const before = system.traced
    await frame(1)
    expect([still(), system.traced - before, system.paused]).toEqual([false, 1, 0])
    await act(async () => useTracedGlassStore.setState({ tracedGlass: 'off' }))
  })

  it('traces nothing while the page rests, and goes on after', async () => {
    const system = await engaged()
    system.settled = true
    useRest.setState({ resting: true })
    const before = system.traced
    await frame(1)
    expect([system.traced - before, system.paused]).toEqual([0, 1])
    stir()
    await frame(2)
    expect([system.traced - before, system.paused]).toEqual([1, 1])
  })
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

describe('the traced glass follows its setting with Bounced light and the look (v35)', () => {
  it('is made and attached with the system, and asks for nothing while its setting is Off', async () => {
    const system = await engaged()
    expect(system.attached).toHaveLength(1)
    expect(system.attached[0].layers).toBeUndefined()
    expect(system.glassWanted).toBe(false)
    expect(page().__ddgi?.glass?.wanted).toBe(false)
  })

  it('On acts at once; Bounced light Off stops it and keeps the stored On; Bounced light On again brings it back', async () => {
    useTracedGlassStore.setState({ tracedGlass: 'on' })
    const system = await engaged()
    const glass = page().__ddgi!.glass!
    expect([glass.wanted, glass.phase, system.glassWanted]).toEqual([true, 'preparing', true])
    // Its texture layers, attached once it is wanted.
    expect(system.attached).toHaveLength(2)
    expect(system.attached[1].layers).toBeDefined()
    await act(async () => {
      useBounceStore.setState({ bounce: 'off' })
      expect([glass.wanted, glass.phase]).toEqual([false, 'off'])
    })
    await settle()
    expect(useTracedGlassStore.getState().tracedGlass).toBe('on')
    await act(async () => useBounceStore.setState({ bounce: 'on' }))
    await settle()
    expect(made.systems).toHaveLength(2)
    expect(page().__ddgi?.glass?.wanted).toBe(true)
    expect(made.systems[1].glassWanted).toBe(true)
  })

  it('follows its own setting and the look while Bounced light stays On', async () => {
    const system = await engaged()
    const glass = page().__ddgi!.glass!
    useTracedGlassStore.setState({ tracedGlass: 'on' })
    expect(glass.wanted).toBe(true)
    useTracedGlassStore.setState({ tracedGlass: 'off' })
    expect(glass.wanted).toBe(false)
    useTracedGlassStore.setState({ tracedGlass: 'on' })
    await act(async () => {
      useLookStore.setState({ look: 'classic' })
      expect(glass.wanted).toBe(false)
      useLookStore.setState({ look: 'new' })
    })
    await settle()
    expect(glass.wanted).toBe(true)
    expect(system.turns).toEqual([true, false, true])
  })

  it('?rtglass=1 with Bounced light Off loads and makes nothing', async () => {
    useTracedGlassStore.setState({ tracedGlass: startingTracedGlass('?rtglass=1', null) })
    useBounceStore.setState({ bounce: 'off' })
    useLookStore.setState({ look: 'new' })
    rig = await mountRig(<GIMount content={createRef<Group>()} />)
    await settle()
    expect(made.systems).toHaveLength(0)
    expect(page().__ddgi).toBeUndefined()
    expect(useTracedGlassStore.getState().tracedGlass).toBe('on')
  })
})
