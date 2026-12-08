import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { isLotEmpty } from '../core/bulldoze'
import { BLUR_MAX, BLUR_MIN, BLUR_STEP } from '../core/constants'
import { exportDoc, importFile } from '../core/save'
import { useHouse } from '../core/store'
import type { CutawayMode } from '../core/types'
import { useUI } from '../core/ui'
import { toggleView, toggleViewRoofs } from '../features/view/view'
import { OptionButton } from './controls'
import {
  blurIcon,
  bulldozeIcon,
  cutawayIcons,
  exportIcon,
  gridIcon,
  importIcon,
  redoIcon,
  toolIcons,
  undoIcon,
  viewIcon,
} from './icons'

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

/** The blur button opens this: on or off, and how strong (SPEC v8.1 Q1). B still toggles. */
function BlurPopover({ onClose }: { onClose: () => void }) {
  const focusBlur = useUI((s) => s.focusBlur)
  const strength = useUI((s) => s.blurStrength)
  return (
    <section className="blur-popover level-card" aria-label="Focus blur" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="popover-row">
        <span>Blur</span>
        <div className="option-row">
          <OptionButton selected={!focusBlur} onClick={() => focusBlur && useUI.getState().toggleFocusBlur()}>
            Off
          </OptionButton>
          <OptionButton selected={focusBlur} onClick={() => focusBlur || useUI.getState().toggleFocusBlur()}>
            On
          </OptionButton>
        </div>
      </div>
      <label className="popover-row">
        <span>Strength</span>
        <input
          type="range"
          className="strength-slider"
          min={BLUR_MIN}
          max={BLUR_MAX}
          step={BLUR_STEP}
          value={strength}
          onChange={(event) => useUI.getState().setBlurStrength(Number(event.target.value))}
        />
        <output className="popover-value">{strength.toFixed(1)}</output>
      </label>
    </section>
  )
}

function BlurButton() {
  const focusBlur = useUI((s) => s.focusBlur)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // A press anywhere else closes the popover.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label="Focus blur"
        aria-pressed={focusBlur}
        aria-expanded={open}
        title="Focus blur: on, off and strength (B toggles)"
        onClick={() => setOpen(!open)}
      >
        {blurIcon}
      </button>
      {open && <BlurPopover onClose={() => setOpen(false)} />}
    </div>
  )
}

function GridButton() {
  const gridShown = useUI((s) => s.gridShown)
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Grid"
      aria-pressed={gridShown}
      title="Show the grid (G); snapping works either way"
      onClick={() => useUI.getState().toggleGrid()}
    >
      {gridIcon}
    </button>
  )
}

/** Enters view mode, and is the way out of it (V). */
function ViewModeButton() {
  const viewing = useUI((s) => s.viewing !== null)
  return (
    <button type="button" className="icon-button" aria-label="View" aria-pressed={viewing} title="View mode (V)" onClick={toggleView}>
      {viewIcon}
    </button>
  )
}

/** All that view mode's top bar holds (SPEC v8.1 Q6). No grid button: view mode shows no grid. */
function ViewingButtons() {
  const roofs = useUI((s) => s.viewing?.roofs ?? true)
  return (
    <div className="cluster-group">
      <ViewModeButton />
      <button type="button" className="icon-button" aria-label="Roofs" aria-pressed={roofs} title="Show the roofs" onClick={toggleViewRoofs}>
        {toolIcons.roof}
      </button>
      <BlurButton />
    </div>
  )
}

function ViewButtons() {
  const cutaway = useUI((s) => s.cutaway)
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
      <BlurButton />
      <GridButton />
      <ViewModeButton />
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
  const viewing = useUI((s) => s.viewing !== null)
  if (viewing) {
    return (
      <div className="cluster glass" role="group" aria-label="View mode">
        <ViewingButtons />
      </div>
    )
  }
  return (
    <div className="cluster glass" role="group" aria-label="History, view and file">
      <HistoryButtons />
      <ViewButtons />
      <FileButtons />
    </div>
  )
}
