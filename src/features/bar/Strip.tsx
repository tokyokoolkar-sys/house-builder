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
import type { Choice, PartRecord } from './kinds/record'
import type { PartId } from './kinds/row'
import { useLeaving } from './leaving'
import { Look } from './Look'
import { pickChange, pickNew, removeNew, thingLook, thingPictures, usePictures, useRefused, type AnyLook } from './looks'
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
  Drawn?: NonNullable<PartRecord['strip']>['Drawn']
  framed: AnyLook | null
  refused: readonly AnyLook[]
  onMoved: (line: HTMLElement) => void
  onPick: (look: AnyLook) => void
}

/** The line itself: one stop for Tab, the arrow keys walk it. */
function Pictures({ label, pictures, Drawn, framed, refused, onMoved, onPick }: PicturesProps) {
  const [walked, setWalked] = useState<AnyLook | null>(null)
  // The one the keys stood on may be gone since.
  const stop = [walked, framed].find((look) => pictures.some((picture) => picture.look === look)) ?? pictures[0].look

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('.picture')]
    const next = WALK[event.key]?.(all.indexOf(document.activeElement as HTMLElement), all.length)
    if (next === undefined) return
    event.preventDefault()
    all[next].focus()
  }
  return (
    <Sideways role="group" label={label} lit={framed} onMoved={onMoved} onKeyDown={onKeyDown}>
      {pictures.map(({ look, name, caption, file, group }) => (
        <button
          key={look}
          type="button"
          className="picture"
          data-look={look}
          data-group={group}
          aria-label={caption && name}
          tabIndex={look === stop ? 0 : -1}
          aria-current={look === framed}
          aria-disabled={refused.includes(look)}
          aria-describedby={refused.includes(look) ? 'strip-says' : undefined}
          onFocus={() => setWalked(look)}
          onClick={() => {
            if (!refused.includes(look)) onPick(look)
          }}
        >
          {Drawn ? (
            <span className="look">
              <Drawn look={look} />
            </span>
          ) : (
            <Look file={file} />
          )}
          <span className="picture-name">{caption ?? name}</span>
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
function Frame({ strip: { mode, kind }, title, says, buttons, children }: { strip: Shown; title: string; says: string | null; buttons: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  // What opened it: the bar's small picture, or its name in the row, which need not be in the hand any more.
  useLeaving(panel, () => document.querySelector<HTMLElement>(mode === 'change' ? '.bar .bar-look' : `.toolbar [data-part="${kind}"]`))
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
const NO_PICTURES: readonly Picture<AnyLook>[] = []

/** One panel for both: "New stair" becomes "Change this stair" where it stands, for the part and its thing have one name. */
function Panel({ strip, thing }: { strip: Shown; thing: BarThing | null }) {
  const part = partRecord(strip.kind as PartId)
  const own = part?.strip
  const useLook: () => AnyLook | null = own?.useLook ?? useNone
  const inHand = useLook()
  const useHow: () => string | null = own?.useHow ?? useNone
  const how = useHow() ?? own?.how ?? null
  const holding = useBar((s) => s.part !== null && s.part === part?.id)
  const line = useRef<HTMLElement>(null)
  const [inView, setInView] = useState<string | null>(null)
  const onMoved = useCallback((element: HTMLElement) => {
    line.current = element
    setInView(groupInView(spotsOf(element), scrolled(element)))
  }, [])
  const doc = useHouse((s) => s.doc)
  const look = useMemo(() => (thing ? thingLook(doc, thing) : null), [doc, thing])
  const useRefusedNew: () => ReturnType<typeof useRefused> = own?.useRefused ?? useNone
  const refusedNew = useRefusedNew()
  const refusedNow = useRefused(thing)
  const refused = thing ? refusedNow : refusedNew
  const next = usePictures(own?.pictures ?? NO_PICTURES)
  const pictures = thing ? thingPictures(doc, thing) : next
  const empty = pictures.length === 0
  if (empty && (thing || !own?.none)) return null
  const nameInHand = pictures.find((picture) => picture.look === inHand)?.name
  const groups = [...new Set(pictures.flatMap(({ group }) => group ?? []))]
  const title = thing ? `Change ${thisThing(doc, thing)}` : (own?.title ?? `New ${own?.noun}`)
  const ready = holding ? how : (own?.idle ?? ANOTHER)
  const says = thing ? (refused?.says ?? null) : empty ? (own?.none ?? null) : refused ? `${ready} ${refused.says}` : ready
  return (
    <Frame
      strip={strip}
      title={title}
      says={says}
      buttons={
        <>
          {groups.length > 1 ? <Jumps groups={groups} inView={inView} line={line} /> : null}
          {!thing && holding && own?.choices && (inHand === null || own.chosenFor?.(inHand) !== false) ? <ChoiceButtons choices={own.choices} /> : null}
          {!thing && holding && own?.Before ? <own.Before /> : null}
          {!thing && part && own?.remove && nameInHand !== undefined ? (
            <button
              type="button"
              className="strip-button strip-remove"
              title={`Delete ${nameInHand}`}
              onClick={(event) => {
                // It goes with the picture: the keys stay in the strip, on the one beside.
                const framed = event.detail === 0 ? line.current?.querySelector('.picture[aria-current="true"]') : null
                const beside = framed?.nextElementSibling ?? framed?.previousElementSibling
                if (beside instanceof HTMLElement) beside.focus()
                removeNew(part.id, inHand!)
              }}
            >
              Delete {nameInHand}
            </button>
          ) : null}
          {!thing && holding && part?.useKeys ? <KeyButtons useKeys={part.useKeys} /> : null}
        </>
      }
    >
      {empty ? null : (
        <Pictures
          label={title}
          pictures={pictures}
          Drawn={thing ? undefined : own?.Drawn}
          framed={look ? (look.mixed ? null : look.value) : inHand}
          refused={refused?.looks ?? []}
          onMoved={onMoved}
          onPick={(picked) => {
            if (thing) pickChange(thing, picked)
            else if (part) pickNew(part.id, picked)
          }}
        />
      )}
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
