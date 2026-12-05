// The one way a change to an existing roof reaches the document.
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'

const same = (a: RoofShape, b: RoofShape) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Replaces the roof `from` with `to` as one undo step. Nothing happens when they
 * are equal, or when the roof is no longer what the edit started from; a result
 * that cannot be a roof is refused with a toast.
 */
export function commitRoof(label: string, from: RoofShape, to: RoofShape): void {
  const current = useHouse.getState().doc.roofs[from.id]
  if (!current || !same(current, from) || same(from, to)) return
  const problem = closingError(to.nodes, to.style, to.bulges)
  if (problem) return useUI.getState().toast(problem)
  useHouse.getState().commit(label, (draft) => {
    draft.roofs[from.id] = structuredClone(to)
  })
}
