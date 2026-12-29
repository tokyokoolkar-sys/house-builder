// The row every selected object's card and the group card start with (SPEC v9 Q8), and v12's Repeat and Save as
// part (SPEC v12 rules 1, 5), which a room's card shows alone.
import { useMemo, useState, type KeyboardEvent } from 'react'
import { canTurn, goWithWalls } from '../core/groupActions'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { setMore, useBar } from '../features/bar/barState'
import { makeRepeat, repeatProblem } from '../features/repeat/actions'
import { nextPartName, saveSelectionAsPart, useParts } from '../features/repeat/parts'
import { selectionHidden, selectionLocked, toggleHidden, toggleLocked } from '../core/visibility'
import { CARD_ACTIONS } from './cardActions'
import { AddToggle } from './StickyToggles'

/** "Save as part"'s inline name field: Enter or Save keeps it, Escape or Cancel drops it. */
function PartName({ onDone }: { onDone: () => void }) {
  const parts = useParts((s) => s.parts)
  const [name, setName] = useState(() => nextPartName(parts))
  const save = () => {
    if (saveSelectionAsPart(name)) onDone()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') save()
    if (event.key === 'Escape') {
      // The card stays open: only the naming is dropped.
      event.stopPropagation()
      onDone()
    }
  }
  return (
    <div className="option-row part-name">
      <input type="text" aria-label="Part name" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={onKeyDown} autoFocus />
      <button type="button" className="option-button" onClick={save}>
        Save
      </button>
      <button type="button" className="option-button" onClick={onDone}>
        Cancel
      </button>
    </div>
  )
}

/** Repeat and Save as part, for any selection; Repeat says why when it cannot. */
function KeepRow() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const [naming, setNaming] = useState(false)
  const problem = useMemo(() => repeatProblem(doc, selected), [doc, selected])
  if (selected.length === 0) return null
  // Several doors and windows leave nothing to keep without their walls; one alone goes into any wall.
  const kept = !goWithWalls(selected)
  // v57 (SPEC v57 rule 20): the repeat it becomes is another thing, and its numbers stand in More: More stays open on it.
  const repeat = () => {
    const { more } = useBar.getState()
    makeRepeat()
    if (more) setMore(true)
  }
  return (
    <>
      <div className="option-row card-row">
        <button type="button" className="option-button" title={problem ?? 'Repeat it in a row or a grid'} disabled={problem !== null} onClick={repeat}>
          Repeat
        </button>
        <button type="button" className="option-button" title={kept ? 'Keep it in this browser, to place again in any house' : 'Doors and windows go with their wall'} disabled={!kept} aria-expanded={naming} onClick={() => setNaming(!naming)}>
          Save as part
        </button>
      </div>
      {naming ? <PartName onDone={() => setNaming(false)} /> : null}
    </>
  )
}

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** An eye with a slash: Hide (SPEC v14 rule 1). */
export function EyeOffIcon() {
  return (
    <svg {...ICON}>
      <path d="M17.9 17.9A10.8 10.8 0 0 1 12 19C5 19 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 5.2A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18.4 18.4 0 0 1-2.2 3.2M1 1l22 22" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  )
}

/** A padlock: Lock (SPEC v14 rule 1). */
export function LockIcon() {
  return (
    <svg {...ICON}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

/** Actions, not choices: plain buttons in the options' look, with no pressed state. `keepOnly`: in the bar's More, whose bar has the others. */
export function CardRow({ keepOnly = false }: { keepOnly?: boolean }) {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  // A door or window alone turns with its wall, so its card offers no turn.
  const turnable = useMemo(() => canTurn(doc, selected), [doc, selected])
  // Hide and Lock show pressed while all of the selection has the flag.
  const hiddenNow = selected.length > 0 && selected.every((one) => selectionHidden(one))
  const lockedNow = selected.length > 0 && selected.every((one) => selectionLocked(one))
  return (
    <>
      {keepOnly ? null : (
        <div className="option-row card-row">
          {CARD_ACTIONS.map(({ label, name, key, turns, run }) => (
            <button
              key={label}
              type="button"
              className="option-button"
              aria-label={name}
              title={`${name ?? label} (${key})`}
              disabled={turns && !turnable}
              onClick={run}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {keepOnly ? null : (
        <div className="option-row card-row-flags">
          <button type="button" className="option-button" aria-label="Hide" aria-pressed={hiddenNow} title="Hide (H)" onClick={() => toggleHidden()}>
            <EyeOffIcon />
          </button>
          <button type="button" className="option-button" aria-label="Lock" aria-pressed={lockedNow} title="Lock (L)" onClick={() => toggleLocked()}>
            <LockIcon />
          </button>
        </div>
      )}
      <KeepRow />
      <AddToggle />
    </>
  )
}
