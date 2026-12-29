// The sizes a held handle is showing, before they are committed. Kept apart from
// the ghost store, whose moving ghost the opening's own pointer moves would overwrite.
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { Id, Opening } from '../../core/types'
import { openingsAs, type Ask } from './changed'
import type { Placed } from './resize'

export interface ResizePreview {
  /** the one that is held */
  id: Id
  placed: Placed
  /** v57 (SPEC v57 rule 26): the others that change with it, as they would be: those selected too, and what makes a corner window with one */
  also?: readonly Opening[]
}

export const useResizePreview = create<{ preview: ResizePreview | null }>()(() => ({ preview: null }))

/** Whether this one is shown by the preview, and not as it stands in the house. */
export const isResized = (preview: ResizePreview | null, id: Id): boolean => preview !== null && (preview.id === id || preview.also?.some((one) => one.id === id) === true)

/**
 * Shows all of them as `ask` has them while the handle of `held` is dragged, or says why one cannot be so: then nothing moves on, for
 * all stop where the first can go no further.
 */
export function showSizes(ids: readonly Id[], held: Id, placed: Placed, ask: Ask): string | null {
  const { openings, refused } = openingsAs(useHouse.getState().doc, ids, ask)
  if (refused.size > 0) return refused.get(held) ?? [...refused.values()][0]
  useResizePreview.setState({ preview: { id: held, placed, also: openings.filter(({ id }) => id !== held) } })
  return null
}
