// v45 (SPEC v45 D2): the neighbour houses drawn in one clay colour instead of their own colours (their glass excepted).
// A setting in this browser, under its own key and never in the house file, Off (colour) unless turned on, as the
// photo textures' setting (core/photo).
import { create } from 'zustand'

export type Clay = 'off' | 'on'

export const CLAY_KEY = 'house-builder:clay'

const isClay = (value: unknown): value is Clay => value === 'off' || value === 'on'

/** The setting a page starts with: the stored setting, else Off. */
export const startingClay = (stored: unknown): Clay => (isClay(stored) ? stored : 'off')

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
