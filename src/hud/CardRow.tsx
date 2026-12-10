// The row every selected object's card and the group card start with (SPEC v9 Q8), and v12's Repeat and Save as
// part (SPEC v12 rules 1, 5), which a room's card shows alone.
import { useMemo, useState, type KeyboardEvent } from 'react'
import { canTurn } from '../core/groupActions'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { makeRepeat, repeatProblem } from '../features/repeat/actions'
import { nextPartName, saveSelectionAsPart, useParts } from '../features/repeat/parts'
import { CARD_ACTIONS } from './cardActions'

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
  return (
    <>
      <div className="option-row card-row">
        <button type="button" className="option-button" title={problem ?? 'Repeat it in a row or a grid'} disabled={problem !== null} onClick={() => void makeRepeat()}>
          Repeat
        </button>
        <button type="button" className="option-button" title="Keep it in this browser, to place again in any house" aria-expanded={naming} onClick={() => setNaming(!naming)}>
          Save as part
        </button>
      </div>
      {naming ? <PartName onDone={() => setNaming(false)} /> : null}
    </>
  )
}

/** Actions, not choices: plain buttons in the options' look, with no pressed state. `keepOnly`: a room's card, which neither turns nor duplicates. */
export function CardRow({ keepOnly = false }: { keepOnly?: boolean }) {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  // A door or window alone turns with its wall, so its card offers no turn.
  const turnable = useMemo(() => canTurn(doc, selected), [doc, selected])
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
      <KeepRow />
    </>
  )
}
