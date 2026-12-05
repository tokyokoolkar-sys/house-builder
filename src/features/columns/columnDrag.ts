// A drag of one column, by its body (move) or a handle (resize). The dragged column is only drawn until the
// button is released; release commits it as one undo step. Esc or a tool switch drops it, so nothing commits.
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { Column, Id } from '../../core/types'

export interface ColumnDrag {
  id: Id
  /** the commit's label, e.g. "Move column" */
  label: string
  /** the column as it is drawn right now */
  column: Column
}

export const useColumnDrag = create<{ drag: ColumnDrag | null }>()(() => ({ drag: null }))

/** The element holding pointer capture for the drag in progress. */
let captured: { element: Element; pointerId: number } | null = null

/** Starts a drag and captures the pointer, so the moves keep coming wherever the cursor goes. */
export function beginColumnDrag(column: Column, label: string, element: Element, pointerId: number): void {
  endColumnDrag(false)
  element.setPointerCapture(pointerId)
  captured = { element, pointerId }
  // On the window, so a release anywhere ends the drag, even above the horizon.
  window.addEventListener('pointerup', onRelease)
  useColumnDrag.setState({ drag: { id: column.id, label, column: { ...column } } })
}

export function updateColumnDrag(column: Column): void {
  useColumnDrag.setState((state) => (state.drag ? { drag: { ...state.drag, column } } : state))
}

/** Ends the drag in progress. With commit, the dragged column is saved if it changed; without, it reverts. */
export function endColumnDrag(commit: boolean): void {
  const { drag } = useColumnDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useColumnDrag.setState({ drag: null })
  if (commit) applyDrag(drag)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endColumnDrag(true)
}

/** One commit per drag, and none when nothing changed (a press that never moved is a click). */
function applyDrag({ id, label, column }: ColumnDrag): void {
  const house = useHouse.getState()
  const saved = house.doc.columns[id]
  if (!saved) return
  const unchanged =
    saved.at.x === column.at.x &&
    saved.at.z === column.at.z &&
    saved.width === column.width &&
    saved.height === column.height
  if (unchanged) return
  house.commit(label, (draft) => {
    const target = draft.columns[id]
    target.at = { x: column.at.x, z: column.at.z }
    target.width = column.width
    target.height = column.height
  })
}
