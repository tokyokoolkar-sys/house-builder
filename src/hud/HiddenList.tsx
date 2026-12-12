// The Hidden and locked list (SPEC v14 rule 15): each hidden or locked object with Show and Unlock, and Show all
// and Unlock all at the top. The top bar's Hidden and locked button opens it; it is the only way back to these.
import { useMemo } from 'react'
import { useHouse } from '../core/store'
import { clearFlags, listFlagged } from '../core/visibility'

export function HiddenList({ onClose }: { onClose: () => void }) {
  const doc = useHouse((s) => s.doc)
  const rows = useMemo(() => listFlagged(doc), [doc])
  const hidden = rows.filter((row) => row.hidden).map((row) => row.selection)
  const locked = rows.filter((row) => row.locked).map((row) => row.selection)
  return (
    <section className="blur-popover parts-popover level-card" aria-label="Hidden and locked" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="option-row">
        <button type="button" className="option-button" disabled={hidden.length === 0} onClick={() => clearFlags(hidden, 'hidden', 'Show all')}>
          Show all
        </button>
        <button type="button" className="option-button" disabled={locked.length === 0} onClick={() => clearFlags(locked, 'locked', 'Unlock all')}>
          Unlock all
        </button>
      </div>
      {rows.map((row) => (
        <div key={`${row.selection.kind}:${row.selection.id}`} className="popover-row">
          <span>{row.label}</span>
          <div className="option-row">
            {row.hidden ? (
              <button type="button" className="option-button" aria-label={`Show ${row.label}`} onClick={() => clearFlags([row.selection], 'hidden', 'Show')}>
                Show
              </button>
            ) : null}
            {row.locked ? (
              <button type="button" className="option-button" aria-label={`Unlock ${row.label}`} onClick={() => clearFlags([row.selection], 'locked', 'Unlock')}>
                Unlock
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </section>
  )
}
