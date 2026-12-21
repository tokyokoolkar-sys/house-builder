// v48 (SPEC v48 rule 10): while a follower's part is selected, its source is outlined faintly, so the link shows.
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { followerOfSelection } from './group'

/** How faint a source's outline is beside a selected follower's. */
export const GLOW_OPACITY = 0.45

/** Whether a selected object is a part of a follower of this source. */
export function useSourceGlow(id: Id): boolean {
  const selected = useUI((s) => s.selected)
  return useHouse((s) => s.doc.followers !== undefined && selected.some((one) => followerOfSelection(s.doc, one)?.source === id))
}
