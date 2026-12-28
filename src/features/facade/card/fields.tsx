// v36: the pattern card's small controls. A number row (label, −, a box to type in, +) that settles on Enter or blur
// and steps with the arrow keys (fieldSession), and a segmented switch. Denser than the HUD's NumberField, so a whole
// pattern fits the card.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FieldRest } from '../../../hud/FieldRest'
import type { FieldRule } from '../../../hud/fieldValue'
import { fieldStep, type Draft, type FieldEvent } from './fieldSession'

interface CardNumberProps {
  label: string
  value: number
  rule: FieldRule
  format: (value: number) => string
  onCommit: (value: number) => void
  disabled?: boolean
  /** the label is the box's name only, not shown (a row that already says what it is) */
  bare?: boolean
}

export function CardNumber({ label, value, rule, format, onCommit, disabled, bare }: CardNumberProps) {
  const [draft, setDraft] = useState<Draft>(null)
  const rest = useRef<HTMLSpanElement>(null)
  const send = (event: FieldEvent, from: Draft = draft) => {
    const next = fieldStep(value, rule, from, event)
    setDraft(next.draft)
    if (next.commit !== null) onCommit(next.commit)
  }
  const name = label.toLowerCase()
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') rest.current?.focus({ preventScroll: true })
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      send({ type: 'step', direction: event.key === 'ArrowUp' ? 1 : -1 })
    } else if (event.key === 'Escape') {
      // Back to the value; the card stays open (as NumberField).
      event.stopPropagation()
      event.currentTarget.dataset.cancelled = 'true'
      setDraft(null)
      rest.current?.focus({ preventScroll: true })
    }
  }
  return (
    <div className="pc-number">
      {bare ? null : <span className="pc-number-label">{label}</span>}
      <button type="button" className="pc-step" aria-label={`Smaller ${name}`} disabled={disabled || value <= rule.min} onClick={() => send({ type: 'step', direction: -1 }, null)}>
        −
      </button>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        value={draft ?? format(value)}
        onFocus={(event) => {
          send({ type: 'focus' })
          const input = event.currentTarget
          requestAnimationFrame(() => input.select())
        }}
        onChange={(event) => send({ type: 'type', text: event.target.value })}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          const cancelled = event.currentTarget.dataset.cancelled === 'true'
          delete event.currentTarget.dataset.cancelled
          send({ type: cancelled ? 'cancel' : 'settle' })
        }}
      />
      <FieldRest ref={rest} says={`${label}: ${format(value)}`} />
      <button type="button" className="pc-step" aria-label={`Larger ${name}`} disabled={disabled || value >= rule.max} onClick={() => send({ type: 'step', direction: 1 }, null)}>
        +
      </button>
    </div>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  options: readonly (readonly [T, ReactNode])[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}

/** One choice of a few, as a row of joined buttons. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: SegmentedProps<T>) {
  return (
    <div className="pc-seg" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} disabled={disabled} onClick={() => key !== value && onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** A labelled row of the card: a small heading over its controls. */
export function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pc-row">
      <span className="pc-row-label">{label}</span>
      {children}
    </div>
  )
}
