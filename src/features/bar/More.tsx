// v55 (SPEC v55 rule 45): More: what is neither on the thing nor in the bar, on one page where the card of anything else stands.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { CardRow } from '../../hud/CardRow'
import { measured } from './barLayout'
import { setMore, useBar } from './barStore'
import { BAR_NAMES, useBarThing, type BarThing } from './barThing'
import { useLeaving } from './leaving'
import { RailingMore } from './RailingMore'
import { StairMore } from './StairMore'
import { useStillRows } from './stillRows'
import './bar.css'

const moreButton = () => document.querySelector<HTMLElement>('.bar .bar-more-button')

function Card({ thing: { kind, id } }: { thing: BarThing }) {
  const card = useRef<HTMLElement>(null)
  useLeaving(card, moreButton)
  useStillRows(card)
  useEffect(() => measured('more')(card.current), [])
  useLayoutEffect(() => {
    const element = card.current
    if (!element) return
    // So that Tab goes on in it; the button that opened it is far from here, and it grows from that side (rule 53).
    const button = moreButton()?.getBoundingClientRect()
    const own = element.getBoundingClientRect()
    if (button) element.style.transformOrigin = `${button.left - own.left}px ${button.top - own.top}px`
    element.focus({ preventScroll: true })
  }, [])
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
