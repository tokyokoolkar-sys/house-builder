// v55 (SPEC v55 rules 36 to 40 and 51): what of the bar is open. Its place on screen is not here: that never draws anything
// anew (barLayout, BarTracker).
import { create } from 'zustand'

/** The bar's own lists and pickers, each under its button. */
export type BarMenu = 'handrail' | 'wood' | 'frame'

interface BarState {
  /** the one list or picker open */
  menu: BarMenu | null
}

export const useBar = create<BarState>()(() => ({ menu: null }))

/** Esc closes one thing at a time (rule 51); false when nothing of the bar is open. */
export function closeTopmost(): boolean {
  if (!useBar.getState().menu) return false
  setMenu(null)
  return true
}

export const setMenu = (menu: BarMenu | null): void => useBar.setState({ menu })
