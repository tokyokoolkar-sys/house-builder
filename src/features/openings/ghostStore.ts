// The one ghost opening on screen: where the placement tool or a drag would put it.
// Its validity is worked out at render time, so a change of kind or a commit is
// seen at once.
import { create } from 'zustand'
import type { Id } from '../../core/types'

export interface OpeningGhost {
  wallId: Id
  /** metres from wall.a to the centre, already snapped */
  offset: number
  /** the opening being dragged, which must not block its own spot; null while placing */
  movingId: Id | null
}

interface GhostState {
  ghost: OpeningGhost | null
  show: (ghost: OpeningGhost) => void
  hide: () => void
}

const same = (a: OpeningGhost, b: OpeningGhost) =>
  a.wallId === b.wallId && a.offset === b.offset && a.movingId === b.movingId

export const useOpeningGhost = create<GhostState>()((set, get) => ({
  ghost: null,
  // Pointer moves arrive every frame; only a change of snapped spot is worth a render.
  show: (next) => {
    const { ghost } = get()
    if (ghost && same(ghost, next)) return
    set({ ghost: next })
  },
  hide: () => {
    if (get().ghost) set({ ghost: null })
  },
}))
