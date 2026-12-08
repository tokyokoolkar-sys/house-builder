// The card for a group of 2+ selected objects (SPEC v8 Q18). The options card draws the heading and,
// above this, the card row (rotate, duplicate, delete; SPEC v9 Q8).
import { mirrorGroup } from '../core/groupActions'

/** Actions, not choices: plain buttons in the options' look, with no pressed state. */
const ACTIONS: [label: string, run: () => void][] = [
  ['Mirror ←→', () => void mirrorGroup('x')],
  ['Mirror ↑↓', () => void mirrorGroup('z')],
]

export function GroupCard() {
  return (
    <div className="option-row">
      {ACTIONS.map(([label, run]) => (
        <button key={label} type="button" className="option-button" onClick={run}>
          {label}
        </button>
      ))}
    </div>
  )
}
