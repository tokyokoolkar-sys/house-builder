// What ends More for anything that is selected: Repeat and Save as part (SPEC v12 rules 1 and 5), and Add to selection for a finger, which
// has no Shift (SPEC v20 20c rule 4).
import { useMemo, useState, type KeyboardEvent } from 'react'
import { goWithWalls, WITH_THEIR_WALL } from '../../core/groupActions'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { makeRepeat, repeatProblem } from '../repeat/actions'
import { nextPartName, saveSelectionAsPart, useParts } from '../repeat/parts'
import { setMore, useBar } from './barState'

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
      // More stays open: only the naming is dropped.
      event.stopPropagation()
      onDone()
    }
  }
  return (
    <div className="option-row keep-name">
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
        <button type="button" className="option-button" title={kept ? 'Keep it in this browser, to place again in any house' : WITH_THEIR_WALL} disabled={!kept} aria-expanded={naming} onClick={() => setNaming(!naming)}>
          Save as part
        </button>
      </div>
      {naming ? <PartName onDone={() => setNaming(false)} /> : null}
    </>
  )
}

/** Stays on until it is pressed again. */
function AddToggle() {
  const on = useStickyKeys((s) => s.add)
  return (
    <div className="option-row">
      <button type="button" className="option-button" aria-pressed={on} title="Add to selection (Shift)" onClick={() => useStickyKeys.getState().setAdd(!on)}>
        Add to selection
      </button>
    </div>
  )
}

export function Keep() {
  return (
    <>
      <KeepRow />
      <AddToggle />
    </>
  )
}
