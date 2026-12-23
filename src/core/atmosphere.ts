// v51 (SPEC v51 rule 11): Atmosphere, the New look's glow, haze and sun rays, switched together. A setting in this
// browser, under its own key and never in the house file, On unless turned off. It starts Off here, and the page turns
// it on (startAtmosphere): the reference renders are drawn without.
import { create } from 'zustand'

export type Atmosphere = 'off' | 'on'

export const ATMOSPHERE_KEY = 'house-builder:atmosphere'

interface AtmosphereState {
  atmosphere: Atmosphere
  setAtmosphere: (atmosphere: Atmosphere) => void
}

export const useAtmosphereStore = create<AtmosphereState>()((set) => ({
  atmosphere: 'off',
  setAtmosphere: (atmosphere) => {
    set({ atmosphere })
    try {
      globalThis.localStorage?.setItem(ATMOSPHERE_KEY, atmosphere)
    } catch {
      // Not kept: the setting still changes for this page.
    }
  },
}))

/** The setting this browser kept, else On. Never called for the reference renders. */
export function startAtmosphere(): void {
  let stored: string | null = null
  try {
    stored = globalThis.localStorage?.getItem(ATMOSPHERE_KEY) ?? null
  } catch {
    // On, as for a browser that kept none.
  }
  useAtmosphereStore.setState({ atmosphere: stored === 'off' ? 'off' : 'on' })
}

/** The setting now. */
export const useAtmosphere = (): Atmosphere => useAtmosphereStore((s) => s.atmosphere)
