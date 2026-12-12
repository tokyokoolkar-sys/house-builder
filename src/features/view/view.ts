// View mode (SPEC v8.1 Q6): the house shown whole up to a chosen level, with nothing to edit.
// It borrows the editing state: the slice is the active level, the cutaway says whether roofs show,
// and the tool is Select with nothing selected, which draws no handles or previews. The rest is switched
// off where it listens (keys, ViewLock, Scene). Leaving puts the borrowed state back.
import { cancelPlacing } from '../../core/groupActions'
import { levelIndex, levelOf } from '../../core/levels'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { CameraMode, HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { setLevelPanel } from '../../hud/levelCardStore'
import { setHover } from '../../scene/highlight/hoverStore'
import { refParams } from '../../scene/refMode'
import { useOpeningGhost } from '../openings/ghostStore'
import { roomAt } from '../rooms/roomFinish'
import { roomsFor } from '../walls/useRooms'
import { recordsOf } from '../../core/collections'

/** The column tool's height follows the active level, which the slice moves; this keeps the chosen one. */
let columnHeight = 0

export function enterView(): void {
  const ui = useUI.getState()
  // Reference pictures have no view mode; entering twice would remember view mode's own state.
  if (ui.viewing || refParams()) return
  // v14: the editing camera (orbit or plan) comes back on leaving.
  const was = { tool: ui.tool, activeLevelId: ui.activeLevelId, cutaway: ui.cutaway, selected: ui.selected, cameraMode: ui.cameraMode }
  columnHeight = ui.columnSettings.height
  cancelPlacing()
  // A drag under way is given up, as Escape gives it up.
  emitToolKey('Escape')
  // A door or window being dragged hears no Escape, and its release would never arrive.
  useOpeningGhost.getState().hide()
  setLevelPanel(null)
  setHover(null)
  const slice = useHouse.getState().doc.levels.at(-1)!.id
  useUI.setState((s) => ({
    viewing: { slice, roofs: true, was },
    tool: 'select',
    // Edit mode would draw handles; it is not kept for afterwards either (SPEC v9 Q14).
    editing: false,
    activeLevelId: slice,
    cutaway: 'up',
    selection: null,
    selected: [],
    hoveredNode: null,
    pickedNode: null,
    // A toast's button (undo a deleted level) would still edit the house.
    toasts: s.toasts.filter((toast) => !toast.action),
  }))
}

function stillThere(doc: HouseDoc, one: Selection): boolean {
  if (one.kind !== 'room') return Object.hasOwn(recordsOf(doc, one.kind), one.id)
  return levelIndex(doc, one.levelId) >= 0 && roomAt(roomsFor(doc, one.levelId), one.at) !== undefined
}

/**
 * Back to editing, putting back what View mode borrowed. `next`, when given, is the camera mode to edit in, set in the
 * same change (the switch's Orbit and Plan buttons, T): the camera rigs then see one change, not two in a row.
 */
export function leaveView(next?: CameraMode): void {
  const { viewing, cameraMode } = useUI.getState()
  if (!viewing) return
  // Nothing begun in view mode is carried out of it.
  cancelPlacing()
  const { doc } = useHouse.getState()
  const { tool, activeLevelId, cutaway, selected, cameraMode: editingMode = 'orbit' } = viewing.was
  const kept = selected.filter((one) => stillThere(doc, one))
  // All at once: setTool and setActiveLevel would each clear the selection being restored.
  useUI.setState({
    viewing: null,
    editing: false,
    tool,
    activeLevelId: levelOf(doc, activeLevelId).id,
    cutaway,
    selected: kept,
    selection: kept.length === 1 ? kept[0] : null,
    // v14: the looking modes are View mode's; editing goes back to the camera it had (SPEC v14 rule 6).
    cameraMode: next ?? (cameraMode === 'elevation' || cameraMode === 'walk' ? (editingMode === 'plan' ? 'plan' : 'orbit') : cameraMode),
  })
  // Through the selection's own filter, which drops what was locked or hidden meanwhile (an undo while viewing).
  useUI.getState().setSelected(kept)
  useUI.getState().setColumnSettings({ height: columnHeight })
}

export function toggleView(): void {
  if (useUI.getState().viewing) leaveView()
  else enterView()
}

export function setViewSlice(id: Id): void {
  const { viewing } = useUI.getState()
  if (!viewing || levelIndex(useHouse.getState().doc, id) < 0) return
  useUI.setState({ viewing: { ...viewing, slice: id }, activeLevelId: id })
}

/** One level up (+1) or down (-1); nothing at either end. */
export function stepViewSlice(step: 1 | -1): void {
  const { viewing } = useUI.getState()
  if (!viewing) return
  const { doc } = useHouse.getState()
  const next = doc.levels[levelIndex(doc, viewing.slice) + step]
  if (next) setViewSlice(next.id)
}

export function toggleViewRoofs(): void {
  const { viewing } = useUI.getState()
  if (!viewing) return
  const roofs = !viewing.roofs
  useUI.setState({ viewing: { ...viewing, roofs }, cutaway: roofs ? 'up' : 'roofOff' })
}
