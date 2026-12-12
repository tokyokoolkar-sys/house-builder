// Sticky Shift and Alt for a finger (SPEC v20 20c rule 4): a finger has no Shift or Alt, so the selection card's
// Add and the Paint card's Pick hold them on until they are tapped off. Pick also turns itself off after one pick.
import { create } from 'zustand'
import { useUI } from './ui'

interface StickyKeys {
  /** Shift's part in the selection: add to it, or take from it */
  add: boolean
  /** Alt's part in the paint tool: pick a finish up */
  pick: boolean
  setAdd: (on: boolean) => void
  setPick: (on: boolean) => void
}

export const useStickyKeys = create<StickyKeys>()((set) => ({
  add: false,
  pick: false,
  setAdd: (on) => set({ add: on }),
  setPick: (on) => set({ pick: on }),
}))

/** Shift held, or Add on. */
export const addHeld = (event: { shiftKey: boolean }): boolean => event.shiftKey || useStickyKeys.getState().add

/** Alt held, or Pick on. */
export const pickHeld = (event: { altKey: boolean }): boolean => event.altKey || useStickyKeys.getState().pick

// The toggles are for the tool they were tapped on: switching tool turns both off.
useUI.subscribe((state, previous) => {
  if (state.tool !== previous.tool) useStickyKeys.setState({ add: false, pick: false })
})
