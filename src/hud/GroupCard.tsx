// The card for a group of 2+ selected objects (SPEC v8 Q18). The options card draws the heading and,
// above this, the card row (rotate, duplicate, delete; SPEC v9 Q8).
import { mirrorGroup } from '../core/groupActions'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { breakApart, joinSelected } from '../features/shapes/join/joinActions'
import { breakableJoin, expandJoins, joinBlock, shapesSelected } from '../features/shapes/join/joins'

/** Actions, not choices: plain buttons in the options' look, with no pressed state. */
const ACTIONS: [label: string, run: () => void][] = [
  ['Mirror ←→', () => void mirrorGroup('x')],
  ['Mirror ↑↓', () => void mirrorGroup('z')],
]

/** Join (SPEC v16 rule 16) when the selection is two or more shapes; off, with its reason as the title, when they cannot join. */
function JoinButton() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const shapes = shapesSelected(doc, expandJoins(doc, selected))
  if (!shapes || shapes.length < 2) return null
  const block = joinBlock(doc, shapes)
  return (
    <button type="button" className="option-button" disabled={block !== null} title={block ?? 'Join these shapes into one solid'} onClick={() => void joinSelected()}>
      Join
    </button>
  )
}

/** Break apart (SPEC v16 rule 18) on a selection of exactly one join's members. */
function BreakApartButton() {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  if (breakableJoin(doc, selected) === null) return null
  return (
    <button type="button" className="option-button" onClick={() => void breakApart()}>
      Break apart
    </button>
  )
}

export function GroupCard() {
  return (
    <div className="option-row">
      {ACTIONS.map(([label, run]) => (
        <button key={label} type="button" className="option-button" onClick={run}>
          {label}
        </button>
      ))}
      <JoinButton />
      <BreakApartButton />
    </div>
  )
}
