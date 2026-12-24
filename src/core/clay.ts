// v45 (SPEC v45 D2), v53 (SPEC v53 rule 20): the neighbour houses drawn in plain clay, or with two quiet tones let in.
// A setting in this browser, under its own key and never in the house file, On (clay) unless turned off, as the photo
// textures' setting (core/photo).
import { create } from 'zustand'

export type Clay = 'off' | 'on'

/** Not v45's key: what was chosen then was between other colours, and everyone starts in clay. */
export const CLAY_KEY = 'house-builder:street-clay'

const isClay = (value: unknown): value is Clay => value === 'off' || value === 'on'

/** The setting a page starts with: the stored setting, else On. */
export const startingClay = (stored: unknown): Clay => (isClay(stored) ? stored : 'on')

/** This browser's stored setting, or null (merely touching localStorage can throw). */
function storedValue(): unknown {
  try {
    return globalThis.localStorage?.getItem(CLAY_KEY) ?? null
  } catch {
    return null
  }
}

interface ClayState {
  clay: Clay
  setClay: (clay: Clay) => void
}

export const useClayStore = create<ClayState>()((set) => ({
  clay: startingClay(storedValue()),
  setClay: (clay) => {
    set({ clay })
    try {
      globalThis.localStorage?.setItem(CLAY_KEY, clay)
    } catch {
      // Not kept: the setting still changes for this page.
    }
  },
}))

/** The setting now. */
export const useClay = (): Clay => useClayStore((s) => s.clay)
