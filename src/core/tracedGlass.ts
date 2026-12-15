// v35 Traced glass (SPEC v35 rule 1): clear glass traced against the house, on top of Bounced light. A setting in this
// browser, under its own key and never in the house file, Off unless turned on. It acts only while Bounced light is On,
// the look is New and the renderer is WebGPU (tracedGlassActs); the stored choice is kept while it cannot act, so
// Bounced light On again brings it back as stored.
import { create } from 'zustand'
import type { Bounce } from './bounce'
import type { Look } from './look'

export type TracedGlass = 'off' | 'on'

export const TRACED_GLASS_KEY = 'house-builder:tracedglass'

const isTracedGlass = (value: unknown): value is TracedGlass => value === 'off' || value === 'on'

/**
 * The setting a page starts with: `?rtglass=1` in the URL turns it on and `?rtglass=0` off for this page load (a
 * developer's override, not kept), then the stored setting, else Off.
 */
export function startingTracedGlass(search: string, stored: unknown): TracedGlass {
  const fromUrl = new URLSearchParams(search).get('rtglass')
  if (fromUrl === '1') return 'on'
  if (fromUrl === '0') return 'off'
  return isTracedGlass(stored) ? stored : 'off'
}

/**
 * This browser's stored setting, or null. Merely touching localStorage can throw (some browsers block it), so it is
 * read in a try, and a failure leaves the setting Off.
 */
function storedValue(): unknown {
  try {
    return globalThis.localStorage?.getItem(TRACED_GLASS_KEY) ?? null
  } catch {
    return null
  }
}

interface TracedGlassState {
  tracedGlass: TracedGlass
  setTracedGlass: (tracedGlass: TracedGlass) => void
}

export const useTracedGlassStore = create<TracedGlassState>()((set) => ({
  tracedGlass: startingTracedGlass(globalThis.location?.search ?? '', storedValue()),
  setTracedGlass: (tracedGlass) => {
    set({ tracedGlass })
    try {
      globalThis.localStorage?.setItem(TRACED_GLASS_KEY, tracedGlass)
    } catch {
      // Not kept: the setting still changes for this page.
    }
  },
}))

/** The setting now. */
export const useTracedGlass = (): TracedGlass => useTracedGlassStore((s) => s.tracedGlass)

/** Whether the setting acts (rule 1): On, with Bounced light On, the New look drawn and the WebGPU renderer. */
export const tracedGlassActs = (tracedGlass: TracedGlass, bounce: Bounce, look: Look, webgpu: boolean): boolean =>
  tracedGlass === 'on' && bounce === 'on' && look === 'new' && webgpu
