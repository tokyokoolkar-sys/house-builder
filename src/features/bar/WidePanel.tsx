// v57 (SPEC v57 rule 21): the wide panel on the right, for what no card has room for: a wall's pattern with its numbers and rules. A line in
// More opens it (WideLine).
import { useEffect, useRef } from 'react'
import { useHouse } from '../../core/store'
import { OptionGroup } from '../../hud/controls'
import { measured } from './barLayout'
import { setWide, useBar } from './barState'
import { useBarThing, type BarThing } from './barThing'
import { thingRecord } from './kinds'
import type { WideRecord } from './kinds/record'
import { useLeaving } from './leaving'
import { useStillRows } from './stillRows'
import './bar.css'

function Panel({ id, what, title, Body }: { id: BarThing['id']; what: string } & WideRecord) {
  const seen = useBar((s) => s.sides[id])
  const name = useHouse((s) => title(s.doc, id, what, seen))
  const panel = useRef<HTMLElement>(null)
  useLeaving(panel, () => document.querySelector<HTMLElement>(`.bar-more [data-wide="${what}"], .bar .bar-more-button`))
  useStillRows(panel)
  useEffect(() => measured('wide')(panel.current), [])
  // So that Tab goes on in it.
  useEffect(() => panel.current?.focus({ preventScroll: true }), [])
  return (
    <section ref={panel} className="options-card bar-wide" aria-label={name} tabIndex={-1}>
      <div className="bar-more-head">
        <h2>{name}</h2>
        <button type="button" className="bar-icon bar-close" aria-label="Close" title="Close (Esc)" onClick={() => setWide(null)}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <Body id={id} what={what} />
    </section>
  )
}

export function WidePanel() {
  const what = useBar((s) => s.wide)
  const thing = useBarThing()
  const wide = thing && !thing.ids ? thingRecord(thing.kind)?.wide : undefined
  return what !== null && wide ? <Panel key={`${thing!.id}:${what}`} id={thing!.id} what={what} {...wide} /> : null
}

/** More's line for it: what it is now, and a press opens the panel. */
export function WideLine({ label, value, what }: { label: string; value: string; what: string }) {
  const open = useBar((s) => s.wide === what)
  return (
    <OptionGroup label={label}>
      <button type="button" className="bar-button bar-wide-line" data-wide={what} aria-label={`${label}: ${value}`} aria-expanded={open} onClick={() => setWide(open ? null : what)}>
        <span>{value}</span>
        <span className="bar-chevron" aria-hidden="true" />
      </button>
    </OptionGroup>
  )
}
