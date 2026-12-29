// The hidden and locked things (SPEC v14 rule 15), in Display since v57: each with Show and Unlock, and Show all and Unlock all at the top.
// It is the only way back to these.
import type { MouseEvent } from 'react'
import { clearFlags, type Listed } from '../core/visibility'

/** The row goes as its button is pressed by a key: the focus goes on to the one beside it, or up to the panel's word. */
function goOn({ detail, currentTarget }: MouseEvent<HTMLElement>): void {
  if (detail !== 0) return
  const row = currentTarget.closest('.top-row')
  if (row && row.querySelectorAll('button').length > 1) return
  const beside = [row?.nextElementSibling, row?.previousElementSibling].find((one) => one?.classList.contains('top-row'))
  const next = beside?.querySelector('button') ?? currentTarget.closest('.top-bar')?.querySelector<HTMLElement>('[aria-expanded="true"]')
  next?.focus()
}

export function HiddenList({ rows }: { rows: readonly Listed[] }) {
  const hidden = rows.filter((row) => row.hidden).map((row) => row.selection)
  const locked = rows.filter((row) => row.locked).map((row) => row.selection)
  return (
    <>
      <div className="option-row">
        <button type="button" className="option-button" disabled={hidden.length === 0} onClick={() => clearFlags(hidden, 'hidden', 'Show all')}>
          Show all
        </button>
        <button type="button" className="option-button" disabled={locked.length === 0} onClick={() => clearFlags(locked, 'locked', 'Unlock all')}>
          Unlock all
        </button>
      </div>
      {rows.map((row) => (
        <div key={`${row.selection.kind}:${row.selection.id}`} className="top-row">
          <span>{row.label}</span>
          <div className="option-row">
            {row.hidden ? (
              <button
                type="button"
                className="option-button"
                aria-label={`Show ${row.label}`}
                onClick={(event) => {
                  goOn(event)
                  clearFlags([row.selection], 'hidden', 'Show')
                }}
              >
                Show
              </button>
            ) : null}
            {row.locked ? (
              <button
                type="button"
                className="option-button"
                aria-label={`Unlock ${row.label}`}
                onClick={(event) => {
                  goOn(event)
                  clearFlags([row.selection], 'locked', 'Unlock')
                }}
              >
                Unlock
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </>
  )
}
