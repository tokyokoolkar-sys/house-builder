// v55 (SPEC v55 rule 45): More: what is neither on the thing nor in the bar, on one page where the card of anything else stands.
import { useEffect, useRef } from 'react'
import { CardRow } from '../../hud/CardRow'
import { measured } from './barLayout'
import { setMore, useBar } from './barStore'
import { BAR_NAMES, useBarThing, type BarThing } from './barThing'
import { useLeaving } from './leaving'
import { RailingMore } from './RailingMore'
import { StairMore } from './StairMore'
import './bar.css'

function Card({ thing: { kind, id } }: { thing: BarThing }) {
  const card = useRef<HTMLElement>(null)
  useLeaving(card, () => document.querySelector<HTMLElement>('.bar .bar-more-button'))
  useEffect(() => measured('more')(card.current), [])
  // So that Tab goes on in it; the button that opened it is far from here.
  useEffect(() => card.current?.focus({ preventScroll: true }), [])
  const name = BAR_NAMES[kind]
  return (
    <section ref={card} className="options-card bar-more" aria-label={`More of this ${name.toLowerCase()}`} tabIndex={-1}>
      <div className="bar-more-head">
        <h2>{name}</h2>
        <button type="button" className="bar-icon bar-close" aria-label="Close" title="Close (Esc)" onClick={() => setMore(false)}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {kind === 'stair' ? <StairMore id={id} /> : kind === 'railing' ? <RailingMore id={id} /> : null}
      <CardRow keepOnly />
    </section>
  )
}

export function More() {
  const open = useBar((s) => s.more)
  const thing = useBarThing()
  return open && thing ? <Card thing={thing} /> : null
}
