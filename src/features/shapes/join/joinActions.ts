// The join card's actions (SPEC v16 rules 16 and 18): one undo step each, on the selection as it is.
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { breakableJoin, expandJoins, joinBlock, keyOf, shapesSelected } from './joins'

/**
 * "Join": one fresh join id on every selected shape (and every member of their joins), each with the first selected
 * shape's finish. One commit; false when the selection cannot be joined.
 */
export function joinSelected(): boolean {
  const { doc, commit } = useHouse.getState()
  const shapes = shapesSelected(doc, expandJoins(doc, useUI.getState().selected))
  if (!shapes || joinBlock(doc, shapes)) return false
  const join = crypto.randomUUID()
  const finish = structuredClone(shapes[0].finish)
  commit('Join', (draft) => {
    for (const { id } of shapes) {
      draft.shapes[id].join = join
      draft.shapes[id].finish = structuredClone(finish)
    }
  })
  return true
}

/** "Break apart": the tag comes off every member of the join the selection is, in one commit. */
export function breakApart(): boolean {
  const { doc, commit } = useHouse.getState()
  const join = breakableJoin(doc, useUI.getState().selected)
  if (join === null) return false
  commit('Break apart', (draft) => {
    for (const shape of Object.values(draft.shapes)) if (keyOf(shape) === join) delete shape.join
  })
  return true
}
