// v57 (SPEC v57 rules 14 and 15): the numbers at the handles of what is selected, one layer for all. NumberTracker moves and writes them;
// React draws only that they are there, and the field one of them becomes when it is clicked.
import { memo, useEffect, useRef, useState, type KeyboardEvent, type WheelEvent } from 'react'
import { endTypingBy, openNumber, useNumbers, type NumberEntry } from '../scene/handleNumbers'
import { draftOf, typedSize, unitOf, type Unit } from '../scene/typedSize'
import './handleNumbers.css'

const owners = new WeakMap<Element, NumberEntry>()
let observer: ResizeObserver | null = null

/** Told by the browser once it has laid them out: reading a size in the frame would have it do so again. */
function measured(records: readonly ResizeObserverEntry[]): void {
  for (const { target, borderBoxSize } of records) owners.get(target)?.sized(borderBoxSize[0].inlineSize, borderBoxSize[0].blockSize)
}

const attach = (entry: NumberEntry) => (element: HTMLElement | null) => {
  if (!element) return
  observer ??= new ResizeObserver(measured)
  owners.set(element, entry)
  entry.shownBy(element)
  observer.observe(element)
  return () => {
    observer?.unobserve(element)
    entry.shownBy(null)
  }
}

/** The one Tab goes to from another: round and round, those that are left out too, which then show. */
function besideOf(entry: NumberEntry, by: 1 | -1): NumberEntry | null {
  const typed = useNumbers.getState().entries.filter((one) => one === entry || (one.typed() && one.props.at() !== null))
  const next = typed[(typed.indexOf(entry) + by + typed.length) % typed.length]
  return next === entry ? null : next
}

function Field({ entry, unit, onLeave }: { entry: NumberEntry; unit: Unit; onLeave: () => void }) {
  const [first] = useState(() => draftOf(entry.props.value() ?? 0, unit))
  const [draft, setDraft] = useState(first)
  const [touched, setTouched] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  /** it is over: leaving the box, which follows, keeps nothing more */
  const over = useRef(false)
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
    // A press on the house ends the typing, and before a handle there hears of it (NumberTracker): of itself the box would lose the focus after.
    const onPress = ({ target }: PointerEvent) => {
      if (target instanceof HTMLCanvasElement) endTypingBy(() => input.current?.blur())
    }
    window.addEventListener('pointerdown', onPress, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', onPress, { capture: true })
      endTypingBy(null)
    }
  }, [])

  const end = (kept: number | null, next: NumberEntry | null = null) => {
    if (over.current) return
    over.current = true
    if (kept !== null) entry.ask(kept)
    openNumber(next)
  }
  // What was not changed is not rounded either. To several it is given all the same (SPEC v57 rule 26), if only by Enter.
  const typed = (entered = false) => {
    if (draft !== first) return typedSize(draft, unit)
    return entry.props.several && (entered || touched) ? entry.props.value() : null
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // The number has the focus before the key is done, and this same press would click it: the field would open again.
      event.preventDefault()
      end(typed(true))
      onLeave()
    } else if (event.key === 'Escape') {
      // Only the field: what is selected stays so (a second Escape lets go of it).
      event.stopPropagation()
      end(null)
      onLeave()
    } else if (event.key === 'Tab') {
      const { shiftKey: back } = event
      const next = besideOf(entry, back ? -1 : 1)
      if (!next) return
      event.preventDefault()
      end(typed(), next)
    }
  }
  return (
    <>
      <input
        ref={input}
        type="text"
        inputMode={unit === '' ? 'numeric' : 'decimal'}
        aria-label={entry.props.word}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          setTouched(true)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => end(typed())}
      />
      <span className="handle-number-unit" aria-hidden="true">
        {unit}
      </span>
      {entry.props.picks ? (
        <div className="handle-number-picks" role="group" aria-label={entry.props.word}>
          {entry.props.picks.map((size) => (
            <button
              key={size}
              type="button"
              tabIndex={-1}
              aria-pressed={Math.abs(size - (entry.props.value() ?? NaN)) < 1e-6}
              // The box keeps the focus until the click, or it would be gone by then.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                end(size)
                onLeave()
              }}
            >
              {entry.props.format?.(size)}
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}

/** The wheel over a number is the camera's, as beside it. */
function passWheel({ nativeEvent }: WheelEvent): void {
  document.querySelector('.scene-canvas canvas')?.dispatchEvent(new globalThis.WheelEvent(nativeEvent.type, nativeEvent))
}

const Label = memo(function Label({ entry }: { entry: NumberEntry }) {
  const open = useNumbers((s) => s.open === entry)
  const button = useRef<HTMLButtonElement>(null)
  const [ref] = useState(() => attach(entry))
  return (
    <div
      ref={ref}
      className="handle-number"
      data-handle={entry.props.name}
      data-open={open || undefined}
      onPointerEnter={() => entry.pointAt(true)}
      onPointerLeave={() => entry.pointAt(false)}
      onFocus={(event) => entry.focusOn(event.target.matches(':focus-visible'))}
      onBlur={() => entry.focusOn(false)}
      onWheel={passWheel}
    >
      {/* Its words are NumberTracker's. It stays under the field, which is as wide. */}
      <button ref={button} type="button" title="Click to type" tabIndex={open ? -1 : undefined} onClick={() => entry.typed() && openNumber(entry)} />
      {open ? <Field entry={entry} unit={unitOf(entry.read() ?? '')} onLeave={() => button.current?.focus({ preventScroll: true })} /> : null}
    </div>
  )
})

export function HandleNumbers() {
  const entries = useNumbers((s) => s.entries)
  return entries.length === 0 ? null : (
    <div className="handle-numbers" role="group" aria-label="Sizes">
      {entries.map((entry) => (
        <Label key={entry.id} entry={entry} />
      ))}
    </div>
  )
}
