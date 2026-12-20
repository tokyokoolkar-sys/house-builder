// v46 (SPEC v46 rule 26): a drag's live shape, shared so the floors it fuses with follow it, and the latch that stops
// rounding for the rest of a drag once working it out takes too long.
import { create } from 'zustand'
import { BLEND_LIVE_MS } from '../../core/constants'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'

/** A floor as a drag has it this moment: its points and curves, and Smooth blend as stored. */
export type LiveFloor = FloorShape & { nodes: Vec2[] }

interface BlendDragState {
  /** the floor being dragged with Smooth blend on, as it is this moment; null while none is */
  live: LiveFloor | null
  /** true while `live` is an arrow pull's (FloorSideArrows), which the floor itself draws; a point or bend drag's is the floor's own */
  pulling: boolean
  show: (live: LiveFloor | null, pulling?: boolean) => void
}

export const useBlendDrag = create<BlendDragState>()((set) => ({
  live: null,
  pulling: false,
  show: (live, pulling = false) => set({ live, pulling: !!live && pulling }),
}))

/** the house as it would be with each live shape put in: one per drag move, so every floor of a group reads the same */
const houses = new WeakMap<object, { doc: HouseDoc; house: HouseDoc }>()

/**
 * The house with `live` laid over its stored floor: the same object for the same house and the same live shape (an
 * object a drag makes once per move), so the floors it fuses with work their group out once between them.
 */
export function dragHouse(doc: HouseDoc, live: Partial<FloorShape>, stored: FloorShape): HouseDoc {
  const found = houses.get(live)
  if (found?.doc === doc) return found.house
  const house = { ...doc, floors: { ...doc.floors, [stored.id]: { ...stored, ...live, id: stored.id } } }
  houses.set(live, { doc, house })
  return house
}

/** The drag's latch: the stored floor whose drag took longer than BLEND_LIVE_MS to round, twice in a row. */
let latched: FloorShape | null = null
/** how many of the drag's moves in a row took longer than BLEND_LIVE_MS to round, and the floor they were of */
let slow = 0
let slowOf: FloorShape | null = null
/** a drag latches after this many slow moves in a row: one slow move alone (the first, before the code is warm; a pause to tidy memory) is no measure */
export const SLOW_MOVES = 2
/** True while the drag of this stored floor is latched (its group draws without rounding until it is let go). */
export const isLatched = (stored: FloorShape): boolean => latched === stored
/** How long rounding the dragged floor's group took for one move, worked out afresh: too long twice in a row latches it. */
export function noteDragTime(stored: FloorShape, ms: number): void {
  if (slowOf !== stored) [slow, slowOf] = [0, stored]
  slow = ms > BLEND_LIVE_MS ? slow + 1 : 0
  if (slow >= SLOW_MOVES) latched = stored
}
/** A drag ended (let go or given up): the next one rounds live again. */
export const endLatch = (): void => {
  latched = null
  slow = 0
  slowOf = null
}

/** The id of the floor a drag is moving, if it is on `levelId` and not `id` itself. */
export const draggedOther = (live: LiveFloor | null, levelId: Id, id: Id | undefined): LiveFloor | null =>
  live && live.levelId === levelId && live.id !== id ? live : null
