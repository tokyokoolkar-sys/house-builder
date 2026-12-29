// v23 (SPEC v23 D2): the challenge brief card: the lot, the street, the wind and the sun's facts, and the one piece of
// advice. Shown when a challenge starts, closed with its button, reopened from More of the street (SPEC v57 rule 19).
import { useEffect, useRef } from 'react'
import { useHouse } from '../../core/store'
import { measured } from '../bar/barLayout'
import { briefLines } from './challenge'
import { hideBrief, useBrief } from './briefStore'
import './brief.css'

function Card() {
  const doc = useHouse((s) => s.doc)
  const card = useRef<HTMLElement>(null)
  useEffect(() => measured('brief')(card.current), [])
  return (
    <section ref={card} className="challenge-brief" aria-label="Brief">
      <div className="challenge-brief-head">
        <h2>Challenge</h2>
        <button type="button" className="bar-icon bar-close" aria-label="Close the brief" title="Close the brief" onClick={hideBrief}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {briefLines(doc).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </section>
  )
}

export function ChallengeBrief() {
  const open = useBrief((s) => s.open)
  // No street, no brief: a project that is not a challenge keeps the flag but shows nothing.
  const street = useHouse((s) => s.doc.site.context !== undefined)
  return open && street ? <Card /> : null
}
