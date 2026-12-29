// v57 (SPEC v57 rules 1 to 4): the parts of a house in words. A press takes one as it was used last.
import { measured } from '../features/bar/barLayout'
import { pressName, useBar } from '../features/bar/barStore'
import { ROW } from '../features/bar/kinds/row'
import { Sideways } from '../features/bar/Sideways'
import { useParts } from '../features/repeat/parts'

const row = measured('tools')
const UNSAVED = ROW.filter(({ id }) => id !== 'saved')

export function Toolbar() {
  const inHand = useBar((s) => s.part)
  const saved = useParts((s) => s.parts.length > 0)
  return (
    <div ref={row} className="toolbar">
      <Sideways role="toolbar" label="Parts of the house" lit={inHand}>
        {(saved ? ROW : UNSAVED).map(({ id, name, key }) => (
          <button
            key={id}
            type="button"
            className="part-name"
            data-part={id}
            aria-pressed={id === inHand}
            aria-keyshortcuts={key?.toUpperCase()}
            title={key ? `${name} (${key.toUpperCase()})` : name}
            onClick={(event) => pressName(id, event.detail)}
          >
            {name}
          </button>
        ))}
      </Sideways>
    </div>
  )
}
