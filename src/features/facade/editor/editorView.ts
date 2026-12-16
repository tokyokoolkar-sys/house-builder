// v36 (SPEC v36 rule 13): what the cell editor shows and how its keys work, apart from its components. The cell itself
// lives in the house (cellEdit.editCell); this holds only the view: the selected part, the gizmo, the outline being drawn.
import { create } from 'zustand'
import { CELL_PARTS_MAX } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { CellPart, CellPartKind, FacadeCell, FacadeMaterialKind, HouseDoc, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { useCellEditor, type CellEditorTarget } from '../editorStore'
import { addPart, deletePart, drawnOutline, duplicatePart, editCell, outlineCloses, patternAt, pointRefused } from './cellEdit'

export type Gizmo = 'translate' | 'rotate' | 'scale'
export type Popover = 'save' | 'place'

interface EditorView {
  /** the selected part's index in the cell, null when none is */
  selected: number | null
  gizmo: Gizmo
  /** the gizmo moves by 5 mm and turns by 5° */
  snap: boolean
  showRepeat: boolean
  popover: Popover | null
  /** the outline being drawn for the selected prism, cell metres on the front plane (x along, z up); null when none is */
  drawing: Vec2[] | null
}

const FIRST: EditorView = { selected: null, gizmo: 'translate', snap: false, showRepeat: true, popover: null, drawing: null }

export const useEditorView = create<EditorView>()(() => ({ ...FIRST }))

export const PART_LABELS: Record<CellPartKind, string> = {
  box: 'Box',
  wedge: 'Wedge',
  cylinder: 'Cylinder',
  prism: 'Prism',
  panel: 'Panel',
  mesh: 'Mesh',
}
/** The material kinds as the card names them. */
export const MATERIAL_LABELS: Record<FacadeMaterialKind, string> = {
  brick: 'Brick',
  terracotta: 'Terracotta',
  corten: 'Corten',
  aluminium: 'Aluminium',
  timber: 'Timber',
  grc: 'GRC',
  concrete: 'Concrete',
  painted: 'Painted',
  glass: 'Glass',
}

/** Each part's name in the list: its kind and its number among the parts of that kind. */
export function partNames(cell: FacadeCell): string[] {
  const seen = new Map<string, number>()
  return cell.parts.map((part) => {
    const n = (seen.get(part.kind) ?? 0) + 1
    seen.set(part.kind, n)
    return `${PART_LABELS[part.kind]} ${n}`
  })
}

export const GIZMO_LABELS: Record<Gizmo, string> = { translate: 'Move part', rotate: 'Turn part', scale: 'Size part' }
export const SNAP_MOVE = 0.005
export const SNAP_TURN = 5

export const CROSSING = 'That point would make the outline cross itself'
export const TOO_FEW = 'An outline needs at least 3 points that do not cross'
export const AT_CAP = `A cell holds at most ${CELL_PARTS_MAX} parts`

const target = (): CellEditorTarget | null => useCellEditor.getState().target
const partsNow = () => {
  const open = target()
  return (open && patternAt(useHouse.getState().doc, open)?.cell.parts) || []
}

export const select = (selected: number | null) => useEditorView.setState({ selected, drawing: null })
export const setGizmo = (gizmo: Gizmo) => useEditorView.setState({ gizmo })
export const setPopover = (popover: Popover | null) => useEditorView.setState({ popover })

export function addKind(kind: CellPartKind): boolean {
  const open = target()
  let index = -1
  const done =
    open !== null &&
    editCell(open, `Cell: add ${PART_LABELS[kind].toLowerCase()}`, (cell) => {
      const added = addPart(cell, kind)
      if (added) index = added.index
      return added?.cell ?? null
    })
  if (!done) {
    if (partsNow().length >= CELL_PARTS_MAX) useUI.getState().toast(AT_CAP)
    return false
  }
  select(index)
  // A prism is drawn: its outline starts at once (Esc keeps the triangle it was given).
  if (kind === 'prism') useEditorView.setState({ drawing: [] })
  return true
}

export function removePart(index: number): boolean {
  const open = target()
  // The selection as it was: the doc's change has followed it already, but a part's twin can fool that.
  const { selected } = useEditorView.getState()
  if (!open || !editCell(open, 'Cell: delete part', (cell) => deletePart(cell, index))) return false
  if (selected !== null) select(selected === index ? null : selected > index ? selected - 1 : selected)
  return true
}

export function duplicateSelected(): boolean {
  const open = target()
  const { selected } = useEditorView.getState()
  if (!open || selected === null) return false
  let index = -1
  const done = editCell(open, 'Cell: duplicate part', (cell) => {
    const copy = duplicatePart(cell, selected)
    if (copy) index = copy.index
    return copy?.cell ?? null
  })
  if (done) select(index)
  else if (partsNow().length >= CELL_PARTS_MAX) useUI.getState().toast(AT_CAP)
  return done
}

/** Starts drawing the selected prism's outline. */
export function startOutline(): void {
  const { selected } = useEditorView.getState()
  if (selected !== null && partsNow()[selected]?.kind === 'prism') useEditorView.setState({ drawing: [], popover: null })
}

export const cancelOutline = () => useEditorView.setState({ drawing: null })

/** Closes the outline being drawn onto the selected prism, one undo step; refused (with a toast) when it cannot close. */
export function finishOutline(): boolean {
  const open = target()
  const { selected, drawing } = useEditorView.getState()
  if (!open || selected === null || !drawing) return false
  let refused = !outlineCloses(drawing)
  const done =
    !refused &&
    editCell(open, 'Cell: outline', (cell) => {
      const drawn = drawnOutline(cell, selected, drawing)
      refused = drawn === null
      return drawn
    })
  if (refused) {
    useUI.getState().toast(TOO_FEW)
    return false
  }
  // Drawn: kept as one step, or the same outline again (no step).
  useEditorView.setState({ drawing: null })
  return done
}

/** A click on the drawing grid: closes the outline on its first point, else adds a point unless it would cross an edge. */
export function outlineClick(point: Vec2, closeWithin: number): void {
  const { drawing } = useEditorView.getState()
  if (!drawing) return
  const first = drawing[0]
  if (first && drawing.length >= 3 && Math.hypot(point.x - first.x, point.z - first.z) <= closeWithin) {
    finishOutline()
    return
  }
  const refused = pointRefused(drawing, point)
  if (refused === 'crossing') useUI.getState().toast(CROSSING)
  if (refused) return
  useEditorView.setState({ drawing: [...drawing, point] })
}

/** Esc's order: an open popover first, then the outline being drawn, then the editor itself. */
export function escape(): void {
  const view = useEditorView.getState()
  if (view.popover) setPopover(null)
  else if (view.drawing) cancelOutline()
  else useCellEditor.getState().close()
}

/**
 * Scrolls an element into view and returns nothing. Chrome (156 on) returns a Promise from scrollIntoView; an effect
 * that handed that back gave React a clean-up that is no function, and closing Save cell blanked the whole app.
 */
export function scrollShown(element: Element | null): void {
  element?.scrollIntoView?.({ block: 'nearest' })
}

export const isTypingTarget = (target: EventTarget | null): boolean => {
  const element = target as Partial<HTMLElement> | null
  const tag = element?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element?.isContentEditable === true
}

export type EditorKey = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'repeat' | 'target' | 'preventDefault' | 'stopPropagation'>

/**
 * The editor's keys, heard on the window before anything else while it is open. A key typed into a field is the field's
 * (and the house ignores those too); every other key stops here, so the house's own shortcuts are off.
 */
export function editorKeyDown(event: EditorKey): void {
  if (!target() || isTypingTarget(event.target)) return
  event.stopPropagation()
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' && !event.shiftKey) editorUndo()
    else if (key === 'z' || key === 'y') editorRedo()
    else if (key === 'd') {
      if (!event.repeat) duplicateSelected()
    } else return
    event.preventDefault()
    return
  }
  if (event.altKey || (event.repeat && key !== 'Backspace')) return
  const view = useEditorView.getState()
  switch (key) {
    case 'Escape':
      escape()
      break
    case 'Enter':
      if (view.drawing) {
        event.preventDefault()
        finishOutline()
      }
      break
    case 'Backspace':
      // While drawing it takes back the last point; otherwise it deletes, as Delete does.
      event.preventDefault()
      if (view.drawing) useEditorView.setState({ drawing: view.drawing.slice(0, -1) })
      else if (!event.repeat && view.selected !== null) removePart(view.selected)
      break
    case 'Delete':
      event.preventDefault()
      if (view.selected !== null && !view.drawing) removePart(view.selected)
      break
    case 'w':
      setGizmo('translate')
      break
    case 'e':
      setGizmo('rotate')
      break
    case 'r':
      setGizmo('scale')
      break
  }
}

/** Copy, cut and paste outside a field are not the house's while the editor is open. */
export function editorClipboard(event: Pick<ClipboardEvent, 'target' | 'stopPropagation'>): void {
  if (target() && !isTypingTarget(event.target)) event.stopPropagation()
}

type HistoryEntry = ReturnType<typeof useHouse.getState>['past'][number]

/**
 * The house's history as it stood when the editor opened: its newest step and its next redo. Undo and redo inside the
 * editor reach only the steps made since (SPEC v36 rule 13), so a Ctrl+Z here never takes back a wall moved before.
 * An entry is the same object for as long as it stays in the history, however far the editor undoes and redoes.
 */
let opening: { past?: HistoryEntry; future?: HistoryEntry } = {}

/** One step back, unless that would go past the editor's opening; quietly nothing then. */
export function editorUndo(): boolean {
  const { past, undo } = useHouse.getState()
  if (past.length === 0 || past.at(-1) === opening.past) return false
  undo()
  return true
}

/** One step forward, only a step undone since the editor opened. */
export function editorRedo(): boolean {
  const { future, redo } = useHouse.getState()
  if (future.length === 0 || future.at(-1) === opening.future) return false
  redo()
  return true
}

const keyOf = (part: CellPart) => JSON.stringify(part)

/**
 * Where a cell's part `index` is once the cell has changed, or null when it is gone. A cell where only that part changed
 * (it was moved, sized, recoloured) keeps it in place; otherwise it is found by what it is, the same among its twins
 * (the second of two identical boxes stays the second).
 */
export function followPart(before: readonly CellPart[], after: readonly CellPart[], index: number): number | null {
  const part = before[index]
  if (!part) return null
  const keys = after.map(keyOf)
  if (before.length === after.length && before.every((one, i) => i === index || keyOf(one) === keys[i])) return index
  const key = keyOf(part)
  const twin = before.slice(0, index).filter((one) => keyOf(one) === key).length
  const found = keys.flatMap((one, i) => (one === key ? [i] : []))
  return found[twin] ?? null
}

/** A target whose pattern is gone (the wall deleted, its layer no pattern) closes the editor. */
function closeIfGone(): boolean {
  const open = target()
  if (open && !patternAt(useHouse.getState().doc, open)) {
    useCellEditor.getState().close()
    return true
  }
  return false
}

/** The selection follows its part through a change of the doc (an edit, an undo, a redo); it lets go when the part is gone. */
function followDoc(before: HouseDoc): void {
  const open = target()
  if (!open || closeIfGone()) return
  const { selected } = useEditorView.getState()
  if (selected === null) return
  const now = patternAt(useHouse.getState().doc, open)!.cell.parts
  const next = followPart(patternAt(before, open)?.cell.parts ?? [], now, selected)
  if (next === null) select(null)
  else if (next !== selected) useEditorView.setState({ selected: next })
}

// Each opening starts with nothing selected and marks where the history stood.
useCellEditor.subscribe((state, previous) => {
  if (state.target !== previous.target) {
    useEditorView.setState({ ...FIRST })
    const { past, future } = useHouse.getState()
    opening = { past: past.at(-1), future: future.at(-1) }
  }
  closeIfGone()
})
useHouse.subscribe((state, previous) => {
  if (state.doc !== previous.doc) followDoc(previous.doc)
})
