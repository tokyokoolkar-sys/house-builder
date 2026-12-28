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

interface GhostState {
  ghost: OpeningGhost | null
  show: (ghost: OpeningGhost) => void
  hide: () => void
}

const same = (a: OpeningGhost, b: OpeningGhost) =>
  a.wallId === b.wallId && a.offset === b.offset && a.movingId === b.movingId && a.free === b.free

export const useOpeningGhost = create<GhostState>()((set, get) => ({
  ghost: null,
  // Pointer moves arrive every frame; only a change of snapped spot is worth a render.
  show: (spot) => {
    const next = { ...spot, free: snapsOff() || undefined }
    const { ghost } = get()
    if (ghost && same(ghost, next)) return
    set({ ghost: next })
  },
  hide: () => {
    if (get().ghost) set({ ghost: null })
  },
}))
