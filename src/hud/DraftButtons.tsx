// The draft buttons (SPEC v20 20c rule 3): Done, Back and Cancel for a drawing tool, and Cancel while a group is
// being placed. They emit the keys the tools already listen for, so each tool keeps its own rules. Turn stands for R,
// which a finger has no other way to press.
import { cancelPlacing } from '../core/groupActions'
import { emitToolKey, type ToolKey } from '../core/toolKeys'
import { DRAFT_BUTTONS, TURN_BUTTON } from './draftKeys'

function KeyButton({ button: { key, label, title } }: { button: { key: ToolKey; label: string; title: string } }) {
  return (
    <button type="button" className="option-button" aria-label={label} title={title} onClick={() => void emitToolKey(key)}>
      {label}
    </button>
  )
}

/** Done, Back and Cancel, with Turn after them for a tool whose R turns its draft (wall, roof). */
export function DraftButtons({ turn = false }: { turn?: boolean }) {
  return (
    <div className="option-row card-row-flags">
      {DRAFT_BUTTONS.map((button) => (
        <KeyButton key={button.label} button={button} />
      ))}
      {turn ? <KeyButton button={TURN_BUTTON} /> : null}
    </div>
  )
}

/** Turn on its own row, for a tool with no draft buttons (opening, furniture, room). */
export function TurnButton() {
  return (
    <div className="option-row card-row-flags">
      <KeyButton button={TURN_BUTTON} />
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
