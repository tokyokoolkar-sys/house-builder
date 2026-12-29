// v55 (SPEC v55 rule 45): More: what is neither on the thing nor in the bar, on one page where the card of anything else stands.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useHouse } from '../../core/store'
import { CardRow } from '../../hud/CardRow'
import { measured } from './barLayout'
import { setMore, useBar } from './barStore'
import { Followers, Follows } from './FollowMore'
import { nameOfThing, thisThing, useBarThing, type BarThing } from './barThing'
import { thingRecord } from './kinds'
import { useLeaving } from './leaving'
import { useStillRows } from './stillRows'
import './bar.css'

const moreButton = () => document.querySelector<HTMLElement>('.bar .bar-more-button')

function Card({ thing }: { thing: BarThing }) {
  const { More: Own, held } = thingRecord(thing.kind)!
  // The parts that follow one thing are set as one here.
  const name = useHouse((s) => nameOfThing(s.doc, thing.ids ? thing : { ...thing, count: 1 }))
  const what = useHouse((s) => thisThing(s.doc, thing))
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
  return (
    <section ref={card} className="options-card bar-more" aria-label={`More of ${what}`} tabIndex={-1}>
      <div className="bar-more-head">
        <h2>{name}</h2>
        <button type="button" className="bar-icon bar-close" aria-label="Close" title="Close (Esc)" onClick={() => setMore(false)}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <Follows thing={thing} />
      {Own ? <Own id={thing.id} ids={thing.ids} /> : null}
      <Followers thing={thing} />
      {held ? null : <CardRow keepOnly />}
    </section>
  )
}

export function More() {
  const open = useBar((s) => s.more)
  const thing = useBarThing()
  return open && thing ? <Card thing={thing} /> : null
}
