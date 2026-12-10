// The snap marker's state: what the pointer caught last, shown by SnapMarker until the drag ends.
import { create } from 'zustand'
import { useUI } from '../../core/ui'
import type { SnapHit } from './objectSnap'

interface MarkState {
  /** the catch to mark, with the height of the plane it was found on; null hides the marker */
  hit: (SnapHit & { y: number }) | null
  show: (hit: (SnapHit & { y: number }) | null) => void
}

export const useSnapMark = create<MarkState>()((set) => ({
  hit: null,
  show: (hit) => set({ hit }),
}))

/** Whether a pointer event may snap to objects: the switch is on and Ctrl is not held (SPEC v11 Q4, Q8). */
export const objectSnapAllowed = (event: { ctrlKey?: boolean } | null | undefined): boolean =>
  useUI.getState().objectSnap && !event?.ctrlKey
