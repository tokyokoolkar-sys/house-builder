// The snap marker's state: what the pointer caught last, shown by SnapMarker until the drag ends.
import { create } from 'zustand'
import { snapsOff } from '../../core/noSnap'
import { useUI } from '../../core/ui'
import type { SnapHit } from './objectSnap'

interface MarkState {
  /** the catch to mark, with the height of the plane it was found on; null hides the marker */
  hit: (SnapHit & { y: number }) | null
  show: (hit: (SnapHit & { y: number }) | null) => void
}

type Shown = MarkState['hit']

/** Same catch, same place: tools call show every frame, and only a change should re-render the marker. */
const sameHit = (p: Shown, q: Shown): boolean => p === q || (p !== null && q !== null && JSON.stringify(p) === JSON.stringify(q))

export const useSnapMark = create<MarkState>()((set, get) => ({
  hit: null,
  show: (hit) => {
    if (!sameHit(get().hit, hit)) set({ hit })
  },
}))

/** Whether a pointer event may snap to objects: the switch is on and Ctrl is not held (SPEC v11 Q4, Q8), v56: nor Alt. */
export const objectSnapAllowed = (event: { ctrlKey?: boolean } | null | undefined): boolean =>
  useUI.getState().objectSnap && !event?.ctrlKey && !snapsOff()
