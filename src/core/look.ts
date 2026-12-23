// The look (SPEC v21 rule 1): Classic draws what v20 drew; New is the look the visual tracks add. It is a setting in this
// browser, under its own key and never in the house file. Plan and Elevation draw Classic whatever it is set to.
import { create } from 'zustand'
import type { CameraMode } from './types'
import { useUI } from './ui'

export type Look = 'classic' | 'new'

export const LOOK_KEY = 'house-builder:look'

const isLook = (value: unknown): value is Look => value === 'classic' || value === 'new'

/**
 * The look a page starts with: `?look=` in the URL wins for this page load, then the stored look, else New (v51; Classic
 * before), but Classic on a phone or tablet, where New has not been tried (SPEC v51 rule 3).
 */
export function startingLook(search: string, stored: unknown, touchOnly = false): Look {
  const fromUrl = new URLSearchParams(search).get('look')
  if (isLook(fromUrl)) return fromUrl
  if (isLook(stored)) return stored
  return touchOnly ? 'classic' : 'new'
}

/** Whether this is a device used by touch alone; a laptop with a touch screen has a finer pointer too. */
export function touchAlone(): boolean {
  const matches = (query: string) => globalThis.matchMedia?.(query).matches ?? false
  return matches('(any-pointer: coarse)') && !matches('(any-pointer: fine)')
}

/** The look a press of the switch asks for. */
export const otherLook = (look: Look): Look => (look === 'new' ? 'classic' : 'new')

/**
 * The look drawn: Classic in Plan and Elevation, whatever is chosen (SPEC v21 rule 1). The camera mode is the
 * editing or viewing one, so a View mode's Elevation is Classic too.
 */
export const effectiveLook = (look: Look, mode: CameraMode): Look => (mode === 'plan' || mode === 'elevation' ? 'classic' : look)

/**
 * This browser's stored look, or null. Merely touching localStorage can throw (some browsers block it), so it is read
 * in a try, and a failure leaves the look a page starts with.
 */
function storedValue(): unknown {
  try {
    return globalThis.localStorage?.getItem(LOOK_KEY) ?? null
  } catch {
    return null
  }
}

interface LookState {
  /** the look chosen, before Plan and Elevation take Classic */
  look: Look
  setLook: (look: Look) => void
}

export const useLookStore = create<LookState>()((set) => ({
  look: startingLook(globalThis.location?.search ?? '', storedValue(), touchAlone()),
  setLook: (look) => {
    set({ look })
    try {
      globalThis.localStorage?.setItem(LOOK_KEY, look)
    } catch {
      // Not kept: the look still changes for this page.
    }
  },
}))

/** The look to draw now. */
export function useLook(): Look {
  const look = useLookStore((s) => s.look)
  const mode = useUI((s) => s.cameraMode)
  return effectiveLook(look, mode)
}

/** The look drawn now, as `useLook` gives it, for code outside React (the finish materials read it when they are made). */
export function currentLook(): Look {
  return effectiveLook(useLookStore.getState().look, useUI.getState().cameraMode)
}

/**
 * Calls `listener` with the look drawn each time it changes, and not otherwise: a store update that leaves the
 * drawn look as it was calls nothing. Returns the function that stops listening.
 */
export function onLookChange(listener: (look: Look) => void): () => void {
  let drawn = currentLook()
  const check = () => {
    const now = currentLook()
    if (now === drawn) return
    drawn = now
    listener(now)
  }
  const stopLook = useLookStore.subscribe(check)
  const stopUI = useUI.subscribe(check)
  return () => {
    stopLook()
    stopUI()
  }
}
