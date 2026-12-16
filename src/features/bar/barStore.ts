// v37 prototype (?bar): whether More is open and which of the bar's lists is, and the bar's element, which the
// tracker in the canvas moves every frame without a render.
import { create } from 'zustand'
import { useUI } from '../../core/ui'

export type BarMenu = 'type' | 'shape' | 'facade' | 'finish'

interface BarState {
  /** today's card, opened from the bar's More */
  more: boolean
  /** the list or picker open under one of the bar's buttons */
  menu: BarMenu | null
  setMore: (more: boolean) => void
  setMenu: (menu: BarMenu | null) => void
}

export const useBar = create<BarState>()((set) => ({
  more: false,
  menu: null,
  setMore: (more) => set({ more, menu: null }),
  setMenu: (menu) => set({ menu }),
}))

/** Esc closes an open list first, then More; false when neither is open, so Esc does what it did. */
export function closeTopmost(): boolean {
  const { menu, more } = useBar.getState()
  if (menu) useBar.setState({ menu: null })
  else if (more) useBar.setState({ more: false })
  return menu !== null || more
}

// Another selection, or none, closes More and any list (DECISIONS v37 round 2 Q2).
const selectedKey = (selected: readonly unknown[]) => JSON.stringify(selected)
useUI.subscribe((state, previous) => {
  if (state.selected !== previous.selected && selectedKey(state.selected) !== selectedKey(previous.selected)) useBar.setState({ more: false, menu: null })
})

let element: HTMLElement | null = null

/** The bar's element while it is shown. */
export const barElement = (): HTMLElement | null => element

/** The bar's ref: React hands the element in when it mounts, and null when it goes. */
export function setBarElement(next: HTMLElement | null): void {
  element = next
}
