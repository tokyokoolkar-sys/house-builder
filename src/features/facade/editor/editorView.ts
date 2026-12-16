// v36 (SPEC v36 rule 13): what the cell editor shows and how its keys work, apart from its components. The cell itself
// lives in the house (cellEdit.editCell); this holds only the view: the selected part, the gizmo, the outline being drawn.
import { create } from 'zustand'
import { CELL_PARTS_MAX } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { CellPartKind, FacadeCell, FacadeMaterialKind, Vec2 } from '../../../core/types'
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
  if (!open || !editCell(open, 'Cell: delete part', (cell) => deletePart(cell, index))) return false
  const { selected } = useEditorView.getState()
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
  if (!outlineCloses(drawing) || !editCell(open, 'Cell: outline', (cell) => drawnOutline(cell, selected, drawing))) {
    useUI.getState().toast(TOO_FEW)
    return false
  }
  useEditorView.setState({ drawing: null })
  return true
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
  const house = useHouse.getState()
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' && !event.shiftKey) house.undo()
    else if (key === 'z' || key === 'y') house.redo()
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

// Each opening starts with nothing selected; a target whose pattern is gone (an undo took it, the wall was deleted)
// closes the editor; a selection the doc no longer has (an undo took the part) lets go.
function follow(): void {
  const open = target()
  if (!open) return
  const pattern = patternAt(useHouse.getState().doc, open)
  if (!pattern) {
    useCellEditor.getState().close()
    return
  }
  const { selected } = useEditorView.getState()
  if (selected !== null && selected >= pattern.cell.parts.length) select(null)
}
useCellEditor.subscribe((state, previous) => {
  if (state.target !== previous.target) useEditorView.setState({ ...FIRST })
  follow()
})
useHouse.subscribe(follow)
