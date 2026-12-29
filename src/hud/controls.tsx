// Shared building blocks for the tools' Options components, so every options
// card looks and behaves the same. Numbers are NumberFields, never sliders (SPEC v7 Q3);
// a plain checkbox inside the card is already styled.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FieldRest } from './FieldRest'
import { fieldValue, type FieldRule } from './fieldValue'

export function OptionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="option-group">
      <legend>{label}</legend>
      <div className="option-row">{children}</div>
    </fieldset>
  )
}

interface OptionButtonProps {
  selected: boolean
  onClick: () => void
  disabled?: boolean
  /** a colour chip shown above the label */
  swatch?: string
  /** why it is disabled, or a keyboard hint */
  title?: string
  /** the visible label, which is also the accessible name */
  children: ReactNode
}

export function OptionButton({ selected, onClick, disabled, swatch, title, children }: OptionButtonProps) {
  return (
    <button
      type="button"
      className="option-button"
      aria-pressed={selected}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {swatch ? <span className="option-swatch" style={{ background: swatch }} aria-hidden="true" /> : null}
      {children}
    </button>
  )
}

interface NumberFieldProps {
  /** names the value, e.g. "Height"; the buttons become "Smaller height" and "Larger height" */
  label: string
  value: number
  rule: FieldRule
  /** how the value reads while the box is not being typed in, e.g. "3.2 m" */
  format: (value: number) => string
  /** a new value, typed or stepped: already rounded and in range, never the value it was */
  onCommit: (value: number) => void
  /** the − and + buttons, when a step is more than value ± step (a wall's next level top); else value ± step */
  onStep?: (direction: 1 | -1) => void
  /** shown in place of the formatted value, e.g. "Level 1 top · 5.7 m"; typing still takes a number */
  text?: string
  /** v57 (SPEC v57 rule 25): it stands for several things that differ, and `value` is one of theirs: the box says so, starts empty, and any number typed is a change */
  mixed?: boolean
}

/**
 * One row: minus | value | plus, with 44 px touch targets, where the value is a box you can type in
 * (SPEC v7 Q3). Enter or leaving the box commits; Escape, or text that is no number, puts it back. v55: the focus stays in the row.
 */
export function NumberField({ label, value, rule, format, onCommit, onStep, text, mixed = false }: NumberFieldProps) {
  const name = label.toLowerCase()
  // What is typed while the box has focus; null while it shows the value.
  const [draft, setDraft] = useState<string | null>(null)
  const rest = useRef<HTMLSpanElement>(null)
  const shown = mixed ? 'Mixed' : (text ?? format(value))
  const commit = (typed: string) => {
    setDraft(null)
    const next = fieldValue(typed, rule)
    if (next !== null && (mixed || next !== value)) onCommit(next)
  }
  const step = (direction: 1 | -1) => {
    if (onStep) return onStep(direction)
    const next = fieldValue(String(value + direction * rule.step), rule)
    if (next !== null && next !== value) onCommit(next)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Leaving the box is what commits.
    if (event.key === 'Enter') rest.current?.focus({ preventScroll: true })
    if (event.key === 'Escape') {
      // Back to the value as it was; leaving then commits nothing. Only that: the card it sits on
      // stays open (a second Escape, outside the box, closes it).
      event.stopPropagation()
      setDraft(null)
      event.currentTarget.dataset.cancelled = 'true'
      rest.current?.focus({ preventScroll: true })
    }
  }
  return (
    <div className="stepper number-field">
      <button type="button" className="option-button" aria-label={`Smaller ${name}`} disabled={!mixed && value <= rule.min} onClick={() => step(-1)}>
        −
      </button>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={draft ?? shown}
        onFocus={(event) => {
          setDraft(mixed ? '' : String(value))
          // After the re-render that puts the bare number in, or the selection is lost.
          const input = event.currentTarget
          requestAnimationFrame(() => input.select())
        }}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          const cancelled = event.currentTarget.dataset.cancelled === 'true'
          delete event.currentTarget.dataset.cancelled
          if (cancelled || draft === null) setDraft(null)
          else commit(draft)
        }}
      />
      <FieldRest ref={rest} says={`${label}: ${shown}`} />
      <button type="button" className="option-button" aria-label={`Larger ${name}`} disabled={!mixed && value >= rule.max} onClick={() => step(1)}>
        +
      </button>
    </div>
  )
}
