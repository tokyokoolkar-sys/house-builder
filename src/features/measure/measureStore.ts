// The measure tool's two points (SPEC v14 rule 12). Shown, never saved: not in the document and not in history.
import { create } from 'zustand'

/** A point in the house: x and z on the plan, y its height. */
export interface MeasurePoint {
  x: number
  y: number
  z: number
}

interface MeasureState {
  a: MeasurePoint | null
  b: MeasurePoint | null
  /** The first click of a pair sets A, the second sets B; a click after a pair starts a new one. */
  click: (at: MeasurePoint) => void
  clear: () => void
}

export const useMeasureStore = create<MeasureState>()((set, get) => ({
  a: null,
  b: null,
  click: (at) => {
    const { a, b } = get()
    if (a && !b) set({ b: at })
    else set({ a: at, b: null })
  },
  clear: () => set({ a: null, b: null }),
}))
