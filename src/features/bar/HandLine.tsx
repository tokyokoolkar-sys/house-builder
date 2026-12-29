// v57 (SPEC v57 rules 5 and 6): one line where the strip stands when there is none, for what nothing else on the page says.
import { useEffect, useRef, type ReactNode } from 'react'
import { cancelPlacing, usePlacing } from '../../core/groupActions'
import { useEditing, useUI } from '../../core/ui'
import { TURN_BUTTON } from '../../hud/draftKeys'
import { measured } from './barLayout'
import { useBar } from './barStore'
import { KeyButtons } from './KeyButtons'
import { partRecord } from './kinds'
import type { KeyFor, PartRecord } from './kinds/record'
import './bar.css'

function Line({ says, children }: { says: string | null; children?: ReactNode }) {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => measured('strip')(line.current), [])
  return (
    <div ref={line} className="hand-line">
      {says ? <p>{says}</p> : null}
      {children}
    </div>
  )
}

const useNothing = () => null
const NO_KEYS: readonly KeyFor[] = []
const useNoKeys = () => NO_KEYS
/** A finger has no R (SPEC v57 rule 12). */
const TURN: readonly KeyFor[] = [TURN_BUTTON]
const useTurn = () => TURN

/** Of the part in the hand: how to use it, only when there is something to say, and what a finger needs. */
function PartLine({ part: { useLine = useNothing, useKeys = useNoKeys } }: { part: PartRecord }) {
  const says = useLine()
  const keys = useKeys()
  if (!says && keys.length === 0) return null
  return <Line says={says}>{keys.length > 0 ? <KeyButtons useKeys={useKeys} /> : null}</Line>
}

export function HandLine() {
  const part = partRecord(useBar((s) => s.part))
  const placing = usePlacing((s) => s.placing !== null)
  const editing = useEditing()
  // Whatever is selected has a bar or a card, which says these two itself.
  const selected = useUI((s) => s.selected.length > 0)
  if (part && !part.strip) return <PartLine key={part.id} part={part} />
  if (placing)
    return (
      <Line says="Click to place">
        <KeyButtons useKeys={useTurn} />
        {selected ? null : (
          <button type="button" className="bar-button" aria-label="Cancel placing" title="Cancel placing (Esc)" onClick={() => cancelPlacing()}>
            Cancel
          </button>
        )}
      </Line>
    )
  return editing && !selected ? <Line says="Edit mode · Tab to leave" /> : null
}
