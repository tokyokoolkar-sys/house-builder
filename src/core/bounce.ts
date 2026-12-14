// Bounced light (SPEC v29): the sun's and lamps' light bounced round the house (v29's DDGI), where the renderer is
// WebGPU. A setting in this browser, under its own key and never in the house file, Off unless turned on.
import { create } from 'zustand'

export type Bounce = 'off' | 'on'

export const BOUNCE_KEY = 'house-builder:bounce'

const isBounce = (value: unknown): value is Bounce => value === 'off' || value === 'on'

/**
 * The setting a page starts with: `?ddgi=1` in the URL turns it on and `?ddgi=0` off for this page load (a developer's
 * override, not kept), then the stored setting, else Off.
 */
export function startingBounce(search: string, stored: unknown): Bounce {
  const fromUrl = new URLSearchParams(search).get('ddgi')
  if (fromUrl === '1') return 'on'
  if (fromUrl === '0') return 'off'
  return isBounce(stored) ? stored : 'off'
}

/**
 * This browser's stored setting, or null. Merely touching localStorage can throw (some browsers block it), so it is
 * read in a try, and a failure leaves the setting Off.
 */
function storedValue(): unknown {
  try {
    return globalThis.localStorage?.getItem(BOUNCE_KEY) ?? null
  } catch {
    return null
  }
}

interface BounceState {
  bounce: Bounce
  setBounce: (bounce: Bounce) => void
}

export const useBounceStore = create<BounceState>()((set) => ({
  bounce: startingBounce(globalThis.location?.search ?? '', storedValue()),
  setBounce: (bounce) => {
    set({ bounce })
    try {
      globalThis.localStorage?.setItem(BOUNCE_KEY, bounce)
    } catch {
      // Not kept: the setting still changes for this page.
    }
  },
}))

/** The setting now. */
export const useBounce = (): Bounce => useBounceStore((s) => s.bounce)
