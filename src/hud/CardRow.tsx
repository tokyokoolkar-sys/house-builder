// The row every selected object's card and the group card start with (SPEC v9 Q8).
import { useMemo } from 'react'
import { canTurn } from '../core/groupActions'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { CARD_ACTIONS } from './cardActions'

/** Actions, not choices: plain buttons in the options' look, with no pressed state. */
export function CardRow() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  // A door or window alone turns with its wall, so its card offers no turn.
  const turnable = useMemo(() => canTurn(doc, selected), [doc, selected])
  return (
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
  )
}
