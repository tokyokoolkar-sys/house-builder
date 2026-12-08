// The card for a group of 2+ selected objects (SPEC v8 Q18). The options card draws the heading.
import { mirrorGroup, rotateGroup, selectedClip, startPlacing } from '../core/groupActions'
import { useHouse } from '../core/store'

function duplicate() {
  const { clip, leftOut } = selectedClip()
  startPlacing({ clip, verb: 'Duplicate', levels: {}, leftOut })
}

/** Actions, not choices: plain buttons in the options' look, with no pressed state. */
const ACTIONS: [label: string, run: () => void][] = [
  ['Duplicate', duplicate],
  ['Rotate 90°', () => void rotateGroup(Math.PI / 2)],
  ['Mirror ←→', () => void mirrorGroup('x')],
  ['Mirror ↑↓', () => void mirrorGroup('z')],
  ['Delete', () => useHouse.getState().deleteSelection()],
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
