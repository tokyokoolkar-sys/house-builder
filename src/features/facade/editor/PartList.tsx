// v36 (SPEC v36 rule 13): the cell editor's parts: add one of each kind (up to CELL_PARTS_MAX), the list to select and
// remove them, and the saved cells (Save cell, Place cell) kept in this browser.
import { useEffect, useRef, useState } from 'react'
import { CELL_PART_KINDS, CELL_PARTS_MAX } from '../../../core/constants'
import { useUI } from '../../../core/ui'
import type { FacadeCell } from '../../../core/types'
import { OptionButton, OptionGroup } from '../../../hud/controls'
import type { CellEditorTarget } from '../editorStore'
import { deleteCell, nextCellName, placeCell, saveCell, useSavedCells } from './cellParts'
import { addKind, AT_CAP, duplicateSelected, PART_LABELS, partNames, removePart, scrollShown, select, setPopover, useEditorView } from './editorView'

/** The six add buttons, greyed once the cell holds CELL_PARTS_MAX parts. */
export function AddParts({ count }: { count: number }) {
  const full = count >= CELL_PARTS_MAX
  return (
    <OptionGroup label="Add a part">
      {CELL_PART_KINDS.map((kind) => (
        <OptionButton key={kind} selected={false} disabled={full} title={full ? AT_CAP : undefined} onClick={() => addKind(kind)}>
          {PART_LABELS[kind]}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

export function PartList({ cell }: { cell: FacadeCell }) {
  const selected = useEditorView((s) => s.selected)
  const names = partNames(cell)
  return (
    <OptionGroup label={`Parts · ${cell.parts.length} of ${CELL_PARTS_MAX}`}>
      {cell.parts.length === 0 ? <p className="cell-hint">No parts: the pattern draws nothing.</p> : null}
      <ul className="cell-parts">
        {names.map((name, index) => (
          <li key={index} className="cell-part-row">
            <button type="button" className="cell-part-name" aria-pressed={selected === index} onClick={() => select(selected === index ? null : index)}>
              {name}
            </button>
            <button type="button" className="cell-part-remove" aria-label={`Delete ${name}`} title="Delete (Del)" onClick={() => removePart(index)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {selected !== null ? (
        <div className="card-row option-row">
          <OptionButton selected={false} disabled={cell.parts.length >= CELL_PARTS_MAX} title="Ctrl+D" onClick={duplicateSelected}>
            Duplicate
          </OptionButton>
          <OptionButton selected={false} title="Del" onClick={() => removePart(selected)}>
            Delete
          </OptionButton>
        </div>
      ) : null}
    </OptionGroup>
  )
}

/** Brings a list opened at the card's foot into view (through scrollShown: never return scrollIntoView's result). */
function useShown() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollShown(ref.current)
  }, [])
  return ref
}

function SaveForm({ cell }: { cell: FacadeCell }) {
  const [name, setName] = useState(() => nextCellName())
  const shown = useShown()
  const save = () => {
    if (saveCell(name, cell)) useUI.getState().toast(`Saved ${name.trim() || 'the cell'}`)
    setPopover(null)
  }
  return (
    <div ref={shown} className="cell-popover" role="group" aria-label="Save cell">
      <input
        type="text"
        className="cell-name"
        aria-label="Cell name"
        value={name}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save()
          if (event.key === 'Escape') setPopover(null)
        }}
      />
      <OptionButton selected={false} onClick={save}>
        Save
      </OptionButton>
    </div>
  )
}

function PlaceList({ target }: { target: CellEditorTarget }) {
  const cells = useSavedCells((s) => s.cells)
  const shown = useShown()
  return (
    <div ref={shown} className="cell-popover" role="group" aria-label="Saved cells">
      {cells.length === 0 ? <p className="cell-hint">No saved cells yet. Save cell keeps this one.</p> : null}
      {cells.map((one, index) => (
        <div key={`${one.saved}-${index}`} className="popover-row">
          <span title={new Date(one.saved).toLocaleString()}>{one.name}</span>
          <div className="option-row">
            <button
              type="button"
              className="option-button"
              aria-label={`Place ${one.name}`}
              onClick={() => {
                placeCell(target, index)
                select(null)
                setPopover(null)
              }}
            >
              Place
            </button>
            <button type="button" className="option-button" aria-label={`Delete ${one.name}`} onClick={() => deleteCell(index)}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Save cell and Place cell, each opening its small list under the buttons (Esc closes it). */
export function SavedCells({ target, cell }: { target: CellEditorTarget; cell: FacadeCell }) {
  const popover = useEditorView((s) => s.popover)
  return (
    <OptionGroup label="Saved cells">
      <OptionButton selected={popover === 'save'} onClick={() => setPopover(popover === 'save' ? null : 'save')}>
        Save cell
      </OptionButton>
      <OptionButton selected={popover === 'place'} onClick={() => setPopover(popover === 'place' ? null : 'place')}>
        Place cell
      </OptionButton>
      {popover === 'save' ? <SaveForm cell={cell} /> : null}
      {popover === 'place' ? <PlaceList target={target} /> : null}
    </OptionGroup>
  )
}
