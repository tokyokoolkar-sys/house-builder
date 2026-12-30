// v55 (SPEC v55 rule 36): the bar beside what is selected, one thing or (SPEC v57 rule 24) several of one kind: what it is, what can
// be done with it, and what it says. What a kind has of its own is in its record (kinds). BarTracker keeps it beside its thing.
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { usePlacing, cancelPlacing, canTurn, goWithWalls, mirrorGroup, turnSelection, WITH_THEIR_WALL } from '../../core/groupActions'
import { duplicate } from '../../core/clipboard'
import { useHouse } from '../../core/store'
import { useEditing, useUI } from '../../core/ui'
import { selectionHidden, selectionLocked, toggleHidden, toggleLocked } from '../../core/visibility'
import { Icon } from '../../hud/Icon'
import { measured } from './barLayout'
import { setMenu, setMore, toggleChange, useBar } from './barStore'
import { removeHeld } from './held'
import { nameOfThing, thisThing, useBarThing, type BarThing } from './barThing'
import { thingRecord } from './kinds'
import { everyOf, type ThingRecord } from './kinds/record'
import { useLeaving } from './leaving'
import { Joins } from './Joins'
import { Look } from './Look'
import { boundThing, thingLook, thingPictures } from './looks'
import { MIXED } from './mixed'
import { Swatches } from './Swatches'
import './bar.css'

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** An eye with a slash: Hide (SPEC v14 rule 1). */
function EyeOffIcon() {
  return (
    <svg {...ICON}>
      <path d="M17.9 17.9A10.8 10.8 0 0 1 12 19C5 19 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 5.2A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18.4 18.4 0 0 1-2.2 3.2M1 1l22 22" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  )
}

/** A padlock: Lock (SPEC v14 rule 1). */
function LockIcon() {
  return (
    <svg {...ICON}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

interface IconButtonProps {
  label: string
  /** none for what has no key */
  keys?: string
  pressed?: boolean
  disabled?: boolean
  /** why it cannot be pressed, which it says then */
  never?: string
  onClick: () => void
  children: ReactNode
}

function IconButton({ label, keys, pressed, never, disabled = never !== undefined, onClick, children }: IconButtonProps) {
  return (
    <button type="button" className="bar-icon" aria-label={label} title={never ? `${label}: ${never}` : keys ? `${label} (${keys})` : label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

/** why that button is grey, which the line under the bar says */
const NOTHING = 'Nothing to put back'

/** Of one that other things make, or several: what was set on them goes. */
function PutBack({ thing, deletes: { says, any, run } }: { thing: BarThing; deletes: NonNullable<ThingRecord['deletes']> }) {
  const some = useHouse((s) => everyOf(thing).some((id) => any(s.doc, id)))
  return <DeleteButton says={says} never={some ? undefined : NOTHING} onClick={() => run(everyOf(thing))} />
}

function DeleteButton({ says = 'Delete', never, onClick }: { says?: string; never?: string; onClick: () => void }) {
  return (
    <IconButton label={says} keys="Del" never={never} onClick={onClick}>
      <Icon>
        <path d="M4 6.5h16M9.5 6.5V4h5v2.5M18 6.5l-.9 13.5H6.9L6 6.5M10 10.5v6M14 10.5v6" />
      </Icon>
    </IconButton>
  )
}

/** What can be done with anything, as icons. */
function Actions({ turns, several }: { turns: boolean; several: boolean }) {
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  // What follows another turns with it.
  const waits = usePlacing((s) => s.placing !== null)
  const turnable = useMemo(() => waits || canTurn(doc, selected), [waits, doc, selected])
  // One alone goes into the hand of its own tool.
  const never = goWithWalls(selected) ? WITH_THEIR_WALL : undefined
  const hidden = selected.length > 0 && selected.every((one) => selectionHidden(one))
  const locked = selected.length > 0 && selected.every((one) => selectionLocked(one))
  return (
    <div className="bar-icons">
      {turns ? (
        <>
          <IconButton label="Turn left" keys="Shift+R" disabled={!turnable} onClick={() => void turnSelection('left')}>
            <Icon>
              <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5" />
            </Icon>
          </IconButton>
          <IconButton label="Turn right" keys="R" disabled={!turnable} onClick={() => void turnSelection('right')}>
            <Icon>
              <path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1l2.6 2.6M20.5 3.5v5h-5" />
            </Icon>
          </IconButton>
        </>
      ) : null}
      {several ? (
        <>
          <IconButton label="Mirror left to right" never={never} onClick={() => void mirrorGroup('x')}>
            <Icon>
              <path d="M12 3.5v17M8.5 7 3 17.5h5.5zM15.5 7 21 17.5h-5.5z" />
            </Icon>
          </IconButton>
          <IconButton label="Mirror front to back" never={never} onClick={() => void mirrorGroup('z')}>
            <Icon>
              <path d="M3.5 12h17M7 8.5 17.5 3v5.5zM7 15.5 17.5 21v-5.5z" />
            </Icon>
          </IconButton>
        </>
      ) : null}
      <IconButton label="Duplicate" keys="Ctrl+D" never={never} onClick={duplicate}>
        <Icon>
          <rect x="9" y="9" width="11.5" height="11.5" rx="2" />
          <path d="M5.5 15h-1A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5v1" />
        </Icon>
      </IconButton>
      <DeleteButton onClick={() => useHouse.getState().deleteSelection()} />
      <IconButton label="Hide" keys="H" pressed={hidden} onClick={() => toggleHidden()}>
        <EyeOffIcon />
      </IconButton>
      <IconButton label="Lock" keys="L" pressed={locked} onClick={() => toggleLocked()}>
        <LockIcon />
      </IconButton>
    </div>
  )
}

/** How it looks, small; it opens the pictures to change that (rule 38). */
function SmallPicture({ thing }: { thing: BarThing }) {
  const { kind } = thing
  const doc = useHouse((s) => s.doc)
  const { value, mixed } = useMemo(() => thingLook(doc, thing), [doc, thing])
  const bound = useMemo(() => boundThing(doc, thing), [doc, thing])
  const open = useBar((s) => s.strip?.mode === 'change' && s.strip.kind === kind)
  const picture = value === null ? undefined : thingPictures(doc, thing).find(({ look }) => look === value)
  // A copy in a repeat is as its original is.
  if (!picture) return null
  const name = mixed ? MIXED : picture.name
  const what = thisThing(doc, thing)
  return (
    <button
      type="button"
      className="bar-look"
      aria-label={`${name}. ${bound ?? `Change ${what}`}`}
      title={bound ?? `${name}: change ${what}`}
      aria-expanded={open}
      disabled={bound !== null}
      onClick={() => toggleChange(kind)}
    >
      {mixed ? null : <Look file={picture.file} />}
      <span className="picture-name">{name}</span>
    </button>
  )
}

/** v57 (SPEC v57 rule 17): what Edit mode shows of this one, on and off; null where a button for it says nothing: of several it shows none. */
function useEditButton(thing: BarThing) {
  const edit = thing.ids ? undefined : thingRecord(thing.kind)!.edit
  const never = useHouse((s) => edit?.never?.(s.doc, thing.id) ?? null)
  const editing = useEditing()
  return edit ? { ...edit, never, lit: editing && never === null } : null
}

function EditButton({ thing }: { thing: BarThing }) {
  const edit = useEditButton(thing)
  if (!edit) return null
  const { name, title, never, lit } = edit
  return (
    <button type="button" className="bar-button" aria-pressed={lit} disabled={never !== null} title={never ?? `${title} (Tab)`} onClick={() => useUI.getState().setEditing(!lit)}>
      {name}
    </button>
  )
}

/** What is wrong with it, each thing once. */
function Problems({ thing }: { thing: BarThing }) {
  const doc = useHouse((s) => s.doc)
  const problems = useMemo(() => {
    const { problem } = thingRecord(thing.kind)!
    return problem ? [...new Set(everyOf(thing).map((id) => problem(doc, id)))].filter((one) => one !== null) : []
  }, [doc, thing])
  return problems.map((problem) => (
    <p key={problem} className="bar-problem" role="alert">
      {problem}
    </p>
  ))
}

/** The line under the bar: what it has to say, and nothing most of the time. */
function Line({ thing }: { thing: BarThing }) {
  const editing = useEditing()
  const said = useEditButton(thing)?.lit === true
  const placing = usePlacing((s) => s.placing !== null)
  const { deletes } = thingRecord(thing.kind)!
  const nothing = useHouse((s) => deletes !== undefined && !everyOf(thing).some((id) => deletes.any(s.doc, id)))
  return (
    <div className="bar-line">
      {/* A lit button above says it already (SPEC v57 rule 5). */}
      {editing && !said ? <p>Edit mode · Tab to leave</p> : null}
      {nothing ? <p>{NOTHING}</p> : null}
      <Problems thing={thing} />
      {/* A copy being placed is given up here by a finger, as Esc does. */}
      {placing ? (
        <button type="button" className="bar-button" aria-label="Cancel placing" title="Cancel placing (Esc)" onClick={() => cancelPlacing()}>
          Cancel
        </button>
      ) : null}
    </div>
  )
}

function MoreButton() {
  const open = useBar((s) => s.more)
  return (
    <button type="button" className="bar-button bar-more-button" aria-expanded={open} title="Sizes and the rest" onClick={() => setMore(!open)}>
      More
    </button>
  )
}

function Bar({ thing }: { thing: BarThing }) {
  const { Also, turns, deletes, held, More } = thingRecord(thing.kind)!
  const name = useHouse((s) => nameOfThing(s.doc, thing))
  const label = useHouse((s) => nameOfThing(s.doc, thing.ids ? thing : { ...thing, count: 1 }))
  const place = useRef<HTMLDivElement>(null)
  useLeaving(place)
  useEffect(() => {
    const forget = measured('bar')(place.current)
    return () => {
      forget?.()
      setMenu(null)
    }
  }, [])
  return (
    <div ref={place} className="bar" role="group" aria-label={label}>
      <div className="bar-body">
        <div className="bar-row">
          <strong className="bar-name">{name}</strong>
          <SmallPicture thing={thing} />
          {/* What the others do is done with what is selected, which is not this (SPEC v57 rule 18). */}
          {held || deletes ? null : <Actions turns={turns !== false} several={thing.ids !== undefined} />}
          {held?.remove || deletes ? (
            <div className="bar-icons">{deletes ? <PutBack thing={thing} deletes={deletes} /> : <DeleteButton onClick={() => void removeHeld()} />}</div>
          ) : null}
          <EditButton thing={thing} />
          {Also ? <Also id={thing.id} ids={thing.ids} /> : null}
          {thing.ids ? <Joins /> : null}
          <Swatches thing={thing} />
          {/* What is only held has in More what its own kind puts there, and no more. */}
          {held && !More ? null : <MoreButton />}
        </div>
        <Line thing={thing} />
      </div>
    </div>
  )
}

export function SelectionBar() {
  const thing = useBarThing()
  // Another thing has a bar of its own, which grows in at its own place.
  return thing ? <Bar key={`${thing.kind}:${thing.id}`} thing={thing} /> : null
}
