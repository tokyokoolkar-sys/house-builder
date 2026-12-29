// The one ghost opening on screen: where the placement tool or a drag would put it.
// Its validity is worked out at render time, so a change of kind or a commit is
// seen at once.
import { create } from 'zustand'
import { snapsOff } from '../../core/noSnap'
import type { Id } from '../../core/types'

export interface OpeningGhost {
  wallId: Id
  /** metres from wall.a to the centre, already snapped */
  offset: number
  /** the opening being dragged, which must not block its own spot; null while placing */
  movingId: Id | null
  /** v56: shown with Alt held, when no corner takes hold of it (cornerSnapped): the same spot is then another opening */
  free?: boolean
}

/** v57: the opening just placed, which the pointer still stands at. */
export interface JustPlaced {
  id: Id
  /** metres along the wall from its centre that count as at it */
  reach: number
}

interface GhostState {
  ghost: OpeningGhost | null
  placed: JustPlaced | null
  show: (ghost: OpeningGhost) => void
  hide: () => void
  /** the pointer is still at what was just placed */
  stay: () => void
  /** nothing to show until the pointer has left what was just placed */
  rest: (placed: JustPlaced) => void
}

const same = (a: OpeningGhost, b: OpeningGhost) =>
  a.wallId === b.wallId && a.offset === b.offset && a.movingId === b.movingId && a.free === b.free

/** Asked for and not yet taken back: whoever hides it on the way from the wall onto the new door shows in the same event that it is still there. */
let leaving = false

export const useOpeningGhost = create<GhostState>()((set, get) => ({
  ghost: null,
  placed: null,
  // Pointer moves arrive every frame; only a change of snapped spot is worth a render.
  show: (spot) => {
    const next = { ...spot, free: snapsOff() || undefined }
    const { ghost } = get()
    if (ghost && same(ghost, next)) return
    set({ ghost: next, placed: null })
  },
  hide: () => {
    if (get().ghost) set({ ghost: null })
    if (!get().placed) return
    leaving = true
    queueMicrotask(() => {
      if (leaving) set({ placed: null })
      leaving = false
    })
  },
  stay: () => {
    leaving = false
  },
  rest: (placed) => {
    leaving = false
    set({ ghost: null, placed })
  },
}))
