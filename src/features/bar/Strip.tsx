// v55 (SPEC v55 rules 38 to 42, 50 and 52): one line of pictures over the row of tools, for the next of a part of the row or for what
// is selected.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useHouse } from '../../core/store'
import { measured } from './barLayout'
import { choose, closeStrip, useBar, type Strip as Shown } from './barStore'
import { thisThing, useBarThing, type BarThing } from './barThing'
import { HandLine } from './HandLine'
import { groupInView, leftForGroup, type Scrolled, type Spot } from './jump'
import { KeyButtons } from './KeyButtons'
import { partRecord } from './kinds'
import type { Choice } from './kinds/record'
import type { PartId } from './kinds/row'
import { useLeaving } from './leaving'
import { Look } from './Look'
import { pickChange, pickNew, thingLook, thingPictures, useRefused, type AnyLook } from './looks'
import type { Picture } from './pictures'
import { Sideways } from './Sideways'
import { smoothly } from './smoothly'
import './bar.css'

const ANOTHER = 'Pick one to place another.'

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
  onMoved: (line: HTMLElement) => void
  onPick: (look: AnyLook) => void
}

/** The line itself: one stop for Tab, the arrow keys walk it. */
function Pictures({ label, pictures, framed, refused, onMoved, onPick }: PicturesProps) {
  const [walked, setWalked] = useState<AnyLook | null>(null)
  const stop = walked ?? framed ?? pictures[0].look

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('.picture')]
    const next = WALK[event.key]?.(all.indexOf(document.activeElement as HTMLElement), all.length)
    if (next === undefined) return
    event.preventDefault()
    all[next].focus()
  }
  return (
    <Sideways role="group" label={label} lit={framed} onMoved={onMoved} onKeyDown={onKeyDown}>
      {pictures.map(({ look, name, file, group }) => (
        <button
          key={look}
          type="button"
          className="picture"
          data-look={look}
          data-group={group}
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
    </Sideways>
  )
}

const spotsOf = (line: HTMLElement): Spot[] =>
  [...line.querySelectorAll<HTMLElement>('.picture[data-group]')].map((picture) => ({ group: picture.dataset.group!, middle: picture.offsetLeft + picture.offsetWidth / 2 }))
const scrolled = ({ scrollLeft, clientWidth, scrollWidth }: HTMLElement): Scrolled => ({ left: scrollLeft, width: clientWidth, whole: scrollWidth })

/** SPEC v57 rule 10: the names of its groups, which move the one line along. */
function Jumps({ groups, inView, line }: { groups: readonly string[]; inView: string | null; line: RefObject<HTMLElement | null> }) {
  const go = (group: string) => {
    const element = line.current
    if (element) element.scrollTo({ left: leftForGroup(spotsOf(element), group, scrolled(element)), behavior: smoothly() })
  }
  return (
    <div className="strip-buttons" role="group" aria-label="Go to">
      {groups.map((group) => (
        <button key={group} type="button" className="strip-button" aria-pressed={group === inView} onClick={() => go(group)}>
          {group}
        </button>
      ))}
    </div>
  )
}

/** SPEC v57 rule 11: how much one click takes; one of them is always lit. */
function ChoiceButtons({ choices }: { choices: readonly Choice[] }) {
  const lit = useBar((s) => s.choice)
  return (
    <div className="strip-buttons" role="group" aria-label="One click takes">
      {choices.map(({ value, name }) => (
        <button key={value} type="button" className="strip-button" aria-pressed={value === lit} onClick={() => choose(value)}>
          {name}
        </button>
      ))}
    </div>
  )
}

/** The panel round the pictures: what they are for, what there is to say, and Close. */
function Frame({ mode, title, says, buttons, children }: { mode: Shown['mode']; title: string; says: string | null; buttons: ReactNode; children: ReactNode }) {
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
        {buttons}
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
  const holding = useBar((s) => s.part !== null && s.part === part?.id)
  const line = useRef<HTMLElement>(null)
  const [inView, setInView] = useState<string | null>(null)
  const onMoved = useCallback((element: HTMLElement) => {
    line.current = element
    setInView(groupInView(spotsOf(element), scrolled(element)))
  }, [])
  const doc = useHouse((s) => s.doc)
  const look = useMemo(() => (thing ? thingLook(doc, thing) : null), [doc, thing])
  const refused = useRefused(thing)
  const pictures = thing ? thingPictures(doc, thing) : (own?.pictures ?? [])
  if (pictures.length === 0) return null
  const groups = [...new Set(pictures.flatMap(({ group }) => group ?? []))]
  const title = thing ? `Change ${thisThing(doc, thing)}` : `New ${own?.noun}`
  const says = thing ? (refused?.says ?? null) : holding ? (own?.how ?? null) : ANOTHER
  return (
    <Frame
      mode={mode}
      title={title}
      says={says}
      buttons={
        <>
          {groups.length > 1 ? <Jumps groups={groups} inView={inView} line={line} /> : null}
          {!thing && holding && own?.choices ? <ChoiceButtons choices={own.choices} /> : null}
          {!thing && holding && part?.useKeys ? <KeyButtons useKeys={part.useKeys} /> : null}
        </>
      }
    >
      <Pictures
        label={title}
        pictures={pictures}
        framed={look ? (look.mixed ? null : look.value) : inHand}
        refused={refused?.looks ?? []}
        onMoved={onMoved}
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
  const change = strip?.mode === 'change'
  // Where no pictures are, what goes on is said in a line (SPEC v57 rules 5 and 6).
  if (!strip || (change && thing?.kind !== strip.kind)) return <HandLine />
  return <Panel key={strip.kind} strip={strip} thing={change ? thing : null} />
}
