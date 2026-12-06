import { useRef, type ChangeEvent } from 'react'
import { isLotEmpty } from '../core/bulldoze'
import { exportDoc, importFile } from '../core/save'
import { useHouse } from '../core/store'
import type { CutawayMode } from '../core/types'
import { useUI } from '../core/ui'
import { blurIcon, bulldozeIcon, cutawayIcons, exportIcon, importIcon, redoIcon, undoIcon } from './icons'

const CUTAWAY_LABELS: Record<CutawayMode, string> = { up: 'Up', roofOff: 'Roof off', cutaway: 'Cut', down: 'Down' }
const CUTAWAY_NAMES: Record<CutawayMode, string> = {
  up: 'walls up',
  roofOff: 'roofs off',
  cutaway: 'cutaway',
  down: 'walls down',
}

function HistoryButtons() {
  const canUndo = useHouse((s) => s.canUndo)
  const canRedo = useHouse((s) => s.canRedo)
  return (
    <div className="cluster-group">
      <button
        type="button"
        className="icon-button"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => useHouse.getState().undo()}
      >
        {undoIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Redo"
        title="Redo (Ctrl+Y)"
        disabled={!canRedo}
        onClick={() => useHouse.getState().redo()}
      >
        {redoIcon}
      </button>
    </div>
  )
}

function ViewButtons() {
  const cutaway = useUI((s) => s.cutaway)
  const focusBlur = useUI((s) => s.focusBlur)
  return (
    <div className="cluster-group">
      <button
        type="button"
        className="icon-button cutaway-button"
        aria-label={`Cutaway mode: ${CUTAWAY_NAMES[cutaway]}`}
        title="Cycle cutaway mode (C)"
        onClick={() => useUI.getState().cycleCutaway()}
      >
        {cutawayIcons[cutaway]}
        <span aria-hidden="true">{CUTAWAY_LABELS[cutaway]}</span>
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Focus blur"
        aria-pressed={focusBlur}
        title="Focus blur (B)"
        onClick={() => useUI.getState().toggleFocusBlur()}
      >
        {blurIcon}
      </button>
    </div>
  )
}

const CLEAR_QUESTION = 'Clear the lot? Everything on every level goes. Undo brings it back.'

function FileButtons() {
  const lotEmpty = useHouse((s) => isLotEmpty(s.doc))
  const picker = useRef<HTMLInputElement>(null)
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Cleared so that picking the same file again fires another change.
    event.target.value = ''
    if (file) void importFile(file)
  }
  return (
    <div className="cluster-group">
      <button type="button" className="icon-button" aria-label="Export house" title="Export house.json" onClick={exportDoc}>
        {exportIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Import house"
        title="Import a house file"
        onClick={() => picker.current?.click()}
      >
        {importIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Clear the lot"
        title="Clear the lot"
        disabled={lotEmpty}
        onClick={() => {
          if (window.confirm(CLEAR_QUESTION)) useHouse.getState().clearLot()
        }}
      >
        {bulldozeIcon}
      </button>
      <input ref={picker} type="file" accept=".json,application/json" onChange={onPick} hidden />
    </div>
  )
}

export function ActionCluster() {
  return (
    <div className="cluster glass" role="group" aria-label="History, view and file">
      <HistoryButtons />
      <ViewButtons />
      <FileButtons />
    </div>
  )
}
