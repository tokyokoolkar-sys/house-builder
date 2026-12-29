// v55 (SPEC v55 rules 38 to 42, 50 and 52): one line of pictures over the row of tools, for the next of a part of the row or for what
// is selected.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type WheelEvent } from 'react'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { measured } from './barLayout'
import { closeStrip, useBar, type Strip as Shown } from './barStore'
import { thisThing, useBarThing, type BarThing } from './barThing'
import { partRecord } from './kinds'
import type { KeyFor } from './kinds/record'
import { nameOf, type PartId } from './kinds/row'
import { useLeaving } from './leaving'
import { Look } from './Look'
import { pickChange, pickNew, thingLook, thingPictures, useRefused, type AnyLook } from './looks'
import type { Picture } from './pictures'
import './bar.css'

const ANOTHER = 'Pick one to place another.'

/** What a finger has no key for (rule 50), while the part is in the hand. */
function Keys({ useKeys }: { useKeys: () => readonly KeyFor[] }) {
  return useKeys().map(({ key, label, title }) => (
    <button key={label} type="button" className="bar-button" title={title} onClick={() => void emitToolKey(key)}>
      {label}
    </button>
  ))
}

/** what the buttons at its ends cover */
const PAGE_BUTTON = 48

/** Marks on the line which ends of it have more to show; nothing is drawn anew by scrolling. */
function markEnds(line: HTMLElement): void {
  const { scrollLeft, clientWidth, scrollWidth, parentElement } = line
  parentElement?.toggleAttribute('data-before', scrollLeft > 1)
  parentElement?.toggleAttribute('data-after', scrollLeft + clientWidth < scrollWidth - 1)
}

/** Brings the framed picture into view, in the middle, where it is not whole in it. */
function reveal(line: HTMLElement): void {
  const framed = line.querySelector<HTMLElement>('[aria-current="true"]')
  if (framed) {
    const { offsetLeft: left, offsetWidth: width } = framed
    if (left < line.scrollLeft + PAGE_BUTTON || left + width > line.scrollLeft + line.clientWidth - PAGE_BUTTON) line.scrollLeft = left - (line.clientWidth - width) / 2
  }
  markEnds(line)
}

const WALK: Record<string, (at: number, count: number) => number> = {
  ArrowRight: (at, count) => (at + 1) % count,
  ArrowLeft: (at, count) => (at - 1 + count) % count,
  Home: () => 0,
  End: (_at, count) => count - 1,
}

interface PicturesProps {
  label: string
  pictures: readonly Picture<AnyLook>[]
  framed: AnyLook | null
  refused: readonly AnyLook[]
  onPick: (look: AnyLook) => void
}

/** The line itself: one stop for Tab, the arrow keys walk it, and it scrolls sideways where it does not fit. */
function Pictures({ label, pictures, framed, refused, onPick }: PicturesProps) {
  const line = useRef<HTMLDivElement>(null)
  const [walked, setWalked] = useState<AnyLook | null>(null)
  const stop = walked ?? framed ?? pictures[0].look

  const measure = useCallback((element: HTMLDivElement | null) => {
    line.current = element
    if (!element) return
    const observer = new ResizeObserver(() => reveal(element))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // The framed picture is in view as it opens, and when another is framed by a pick or an undo.
  useLayoutEffect(() => {
    if (line.current) reveal(line.current)
  }, [framed])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('.picture')]
    const next = WALK[event.key]?.(all.indexOf(document.activeElement as HTMLElement), all.length)
    if (next === undefined) return
    event.preventDefault()
    all[next].focus()
  }
  // A wheel that only turns up and down moves it sideways, there being nothing else to scroll.
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (event.deltaX === 0) event.currentTarget.scrollLeft += event.deltaY
  }
  const page = (way: 1 | -1) =>
    line.current?.scrollBy({ left: way * line.current.clientWidth * 0.7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  return (
    <div className="strip-view">
      <div ref={measure} className="strip-line" role="group" aria-label={label} onKeyDown={onKeyDown} onWheel={onWheel} onScroll={(event) => markEnds(event.currentTarget)}>
        {pictures.map(({ look, name, file }) => (
          <button
            key={look}
            type="button"
            className="picture"
            data-look={look}
            tabIndex={look === stop ? 0 : -1}
            aria-current={look === framed}
            aria-disabled={refused.includes(look)}
            aria-describedby={refused.includes(look) ? 'strip-says' : undefined}
            onFocus={() => setWalked(look)}
            onClick={() => {
              if (!refused.includes(look)) onPick(look)
            }}
          >
            <Look file={file} />
            <span className="picture-name">{name}</span>
          </button>
        ))}
      </div>
      {/* For a mouse without a sideways wheel; the keys walk the pictures themselves. */}
      <button type="button" className="strip-page" data-way="before" tabIndex={-1} aria-hidden="true" onClick={() => page(-1)}>
        <span className="bar-chevron" />
      </button>
      <button type="button" className="strip-page" data-way="after" tabIndex={-1} aria-hidden="true" onClick={() => page(1)}>
        <span className="bar-chevron" />
      </button>
    </div>
  )
}

/** The panel round the pictures: what they are for, what there is to say, and Close. */
function Frame({ mode, title, says, keys, children }: { mode: Shown['mode']; title: string; says: string | null; keys: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  // The button that opened it: the bar's small picture, or the tool in the hand.
  useLeaving(panel, () => document.querySelector<HTMLElement>('.bar .bar-look, .toolbar [aria-pressed="true"]'))
  useEffect(() => measured('strip')(panel.current), [])
  // Opened from the bar the keys go on in the pictures; a tool leaves them where they were.
  useEffect(() => {
    if (mode === 'change') panel.current?.querySelector<HTMLElement>('.picture[aria-current="true"]')?.focus({ preventScroll: true })
  }, [mode])
  return (
    <section ref={panel} className="strip" aria-label={title}>
      <div className="strip-head">
        <h2>{title}</h2>
        <p id="strip-says">{says}</p>
        {keys}
        <button type="button" className="bar-icon strip-close" aria-label="Close" title="Close (Esc)" onClick={closeStrip}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {children}
    </section>
  )
}

const useNone = () => null

/** One panel for both: "New stair" becomes "Change this stair" where it stands, for the part and its thing have one name. */
function Panel({ strip, thing }: { strip: Shown; thing: BarThing | null }) {
  const { mode, kind } = strip
  const part = partRecord(kind as PartId)
  const own = part?.strip
  const useLook: () => AnyLook | null = own?.useLook ?? useNone
  const inHand = useLook()
  const holding = useUI((s) => part !== undefined && s.tool === nameOf(part.id).tool)
  const doc = useHouse((s) => s.doc)
  const look = useMemo(() => (thing ? thingLook(doc, thing) : null), [doc, thing])
  const refused = useRefused(thing)
  const pictures = thing ? thingPictures(doc, thing) : (own?.pictures ?? [])
  if (pictures.length === 0) return null
  const title = thing ? `Change ${thisThing(doc, thing)}` : `New ${own?.noun}`
  const says = thing ? (refused?.says ?? null) : holding ? (own?.how ?? null) : ANOTHER
  return (
    <Frame mode={mode} title={title} says={says} keys={!thing && holding && part?.useKeys ? <Keys useKeys={part.useKeys} /> : null}>
      <Pictures
        label={title}
        pictures={pictures}
        framed={look ? (look.mixed ? null : look.value) : inHand}
        refused={refused?.looks ?? []}
        onPick={(next) => {
          if (thing) pickChange(thing, next)
          else if (part) pickNew(part.id, next)
        }}
      />
    </Frame>
  )
}

export function Strip() {
  const strip = useBar((s) => s.strip)
  const thing = useBarThing()
  if (!strip) return null
  const change = strip.mode === 'change'
  if (change && thing?.kind !== strip.kind) return null
  return <Panel key={strip.kind} strip={strip} thing={change ? thing : null} />
}
