// v23 (SPEC v23 D2): the challenge brief card: the lot, the street, the wind and the sun's facts, and the one piece of
// advice. Shown when a challenge starts, closed with its button, reopened from the Site card's Brief button.
import { useHouse } from '../../core/store'
import { briefLines } from './challenge'
import { hideBrief, useBrief } from './briefStore'

export function ChallengeBrief() {
  const open = useBrief((s) => s.open)
  const doc = useHouse((s) => s.doc)
  // No street, no brief: a project that is not a challenge keeps the flag but shows nothing.
  if (!open || !doc.site.context) return null
  const lines = briefLines(doc)
  return (
    <section className="challenge-brief level-card" aria-label="Brief" style={{ position: 'absolute', top: 'calc(var(--edge) + 120px)', left: 'var(--edge)', width: 280, maxWidth: 'calc(100% - 2 * var(--edge))', pointerEvents: 'auto', padding: 12 }}>
      <div className="popover-row">
        <strong>Challenge</strong>
        <button type="button" className="option-button" aria-label="Close the brief" onClick={hideBrief}>
          Close
        </button>
      </div>
      {lines.map((line) => (
        <p key={line} className="column-hint">
          {line}
        </p>
      ))}
    </section>
  )
}
