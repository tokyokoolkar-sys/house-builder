// A drag of one column, by its body (move) or one of its handles (height, width, v57: base). The dragged column is only
// drawn until the button is released; release commits it as one undo step. Esc or a tool switch drops it.
import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { bottomOf } from '../../core/levels'
import { editEach } from '../../core/editEach'
import { setBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Column, HouseDoc, Id, Vec2 } from '../../core/types'
import { clickSlop, fingerCancelled } from '../../core/pointer'

export type ColumnDragKind = 'move' | 'height' | 'width' | 'base'

/**
 * Where a move grabbed the column: the height of the press, and the column's centre relative to the
 * ground point under the press. Moving keeps that grip, so the column does not jump to the ground behind it.
 */
export interface ColumnGrip {
  y: number
  offset: Vec2
}

export interface ColumnDrag {
  id: Id
  kind: ColumnDragKind
  /** the column as it is drawn right now */
  column: Column
  /** v57 (SPEC v57 rule 26): the others selected with it, as an arrow has them */
  also?: readonly Column[]
  /** the press, in client pixels, to tell a click from a drag */
  start: { x: number; y: number }
  /** set for a move only */
  grip: ColumnGrip | null
  /** the house the drag began on: a release after an undo or any other change commits nothing */
  doc: HouseDoc
}

const LABELS: Record<Exclude<ColumnDragKind, 'base'>, string> = {
  move: 'Move column',
  height: 'Resize column',
  width: 'Resize column',
}

export const useColumnDrag = create<{ drag: ColumnDrag | null }>()(() => ({ drag: null }))

/** The column as the drag has it, or as it is. */
export const drawnColumn = (drag: ColumnDrag | null, column: Column): Column => (drag?.id === column.id ? drag.column : (drag?.also?.find(({ id }) => id === column.id) ?? column))

/** The element holding pointer capture for the drag in progress. */
let captured: { element: Element; pointerId: number } | null = null

/** Starts a drag from a press and captures the pointer, so the moves keep coming wherever the cursor goes. */
export function beginColumnDrag(column: Column, kind: ColumnDragKind, press: ThreeEvent<PointerEvent>): void {
  endColumnDrag(false)
  const element = press.target as Element
  element.setPointerCapture(press.pointerId)
  captured = { element, pointerId: press.pointerId }
  // On the window, so a release anywhere ends the drag, even above the horizon.
  window.addEventListener('pointerup', onRelease)
  // v20 rule 2: a second finger landing gives the drag up.
  window.addEventListener('pointercancel', onCancel)
  const grip: ColumnGrip | null =
    kind === 'move'
      ? { y: press.point.y, offset: { x: column.at.x - press.point.x, z: column.at.z - press.point.z } }
      : null
  useColumnDrag.setState({
    drag: { id: column.id, kind, column: { ...column }, start: { x: press.clientX, y: press.clientY }, grip, doc: useHouse.getState().doc },
  })
}

/** False until the pointer has travelled past the click slop: a press that barely moves is a click. */
export function pastClickSlop(drag: ColumnDrag, event: { clientX: number; clientY: number }): boolean {
  return Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > clickSlop()
}

export function updateColumnDrag(column: Column): void {
  useColumnDrag.setState((state) => (state.drag ? { drag: { ...state.drag, column } } : state))
}

/** Ends the drag in progress. With commit, the dragged column is saved if it changed; without, it reverts. */
export function endColumnDrag(commit: boolean): void {
  const { drag } = useColumnDrag.getState()
  if (!drag) return
  window.removeEventListener('pointerup', onRelease)
  window.removeEventListener('pointercancel', onCancel)
  captured?.element.releasePointerCapture(captured.pointerId)
  captured = null
  useColumnDrag.setState({ drag: null })
  if (commit) applyDrag(drag)
}

function onRelease(event: PointerEvent): void {
  if (event.button === 0) endColumnDrag(true)
}

function onCancel(event: Event): void {
  if (fingerCancelled(event)) endColumnDrag(false)
}

/** One commit per drag, and none when nothing changed. */
function applyDrag({ id, kind, column, also = [], doc }: ColumnDrag): void {
  const house = useHouse.getState()
  const saved = house.doc.columns[id]
  if (!saved || house.doc !== doc) return
  const drawn = new Map([...also, column].map((one) => [one.id, one]))
  const ids = [...drawn.keys()]
  // v57: how high it stands has its own limits and its shortening.
  if (kind === 'base') return void setBase('column', ids, (own) => own + bottomOf(column) - bottomOf(saved))
  editEach(LABELS[kind], 'column', ids, (own) => {
    const { at, width, height } = drawn.get(own.id)!
    return { ...own, at: { x: at.x, z: at.z }, width, height }
  })
}
