// The draft buttons (SPEC v20 20c rule 3): Done, Back and Cancel for a drawing tool, and Cancel while a group is
// being placed. They emit the keys the tools already listen for, so each tool keeps its own rules.
import { cancelPlacing } from '../core/groupActions'
import { emitToolKey } from '../core/toolKeys'
import { DRAFT_BUTTONS } from './draftKeys'

export function DraftButtons() {
  return (
    <div className="option-row card-row-flags">
      {DRAFT_BUTTONS.map(({ key, label, title }) => (
        <button key={label} type="button" className="option-button" aria-label={label} title={title} onClick={() => void emitToolKey(key)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Cancel while a group is placed: what Esc does there. */
export function PlacingCancel() {
  return (
    <div className="option-row card-row-flags">
      <button type="button" className="option-button" aria-label="Cancel placing" title="Cancel placing (Esc)" onClick={() => cancelPlacing()}>
        Cancel
      </button>
    </div>
  )
}
