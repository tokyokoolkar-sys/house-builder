// Shared building blocks for the tools' Options components, so every options
// card looks and behaves the same. Numbers are NumberFields, never sliders (SPEC v7 Q3);
// a plain checkbox inside the card is already styled.
import { useState, type KeyboardEvent, type ReactNode } from 'react'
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

interface StepperProps {
  /** names the value, e.g. "Height"; the buttons become "Smaller height" and "Larger height" */
  label: string
  /** the value as shown, e.g. "3.0 m" */
  text: string
  onStep: (direction: 1 | -1) => void
  /** which ends are reached, so the button on that side is disabled */
  atMin?: boolean
  atMax?: boolean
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
}

/**
 * One row: minus | value | plus, with 44 px touch targets, where the value is a box you can type in
 * (SPEC v7 Q3). Enter or leaving the box commits; Escape, or text that is no number, puts it back.
 */
export function NumberField({ label, value, rule, format, onCommit, onStep, text }: NumberFieldProps) {
  const name = label.toLowerCase()
  // What is typed while the box has focus; null while it shows the value.
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (typed: string) => {
    setDraft(null)
    const next = fieldValue(typed, rule)
    if (next !== null && next !== value) onCommit(next)
  }
  const step = (direction: 1 | -1) => {
    if (onStep) return onStep(direction)
    const next = fieldValue(String(value + direction * rule.step), rule)
    if (next !== null && next !== value) onCommit(next)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') {
      // Back to the value as it was; blurring then commits nothing.
      setDraft(null)
      event.currentTarget.dataset.cancelled = 'true'
      event.currentTarget.blur()
    }
  }
  return (
    <div className="stepper number-field">
      <button type="button" className="option-button" aria-label={`Smaller ${name}`} disabled={value <= rule.min} onClick={() => step(-1)}>
        −
      </button>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={draft ?? text ?? format(value)}
        onFocus={(event) => {
          setDraft(String(value))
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
      <button type="button" className="option-button" aria-label={`Larger ${name}`} disabled={value >= rule.max} onClick={() => step(1)}>
        +
      </button>
    </div>
  )
}

/** One row: minus | value | plus, with 44 px touch targets. */
export function Stepper({ label, text, onStep, atMin, atMax }: StepperProps) {
  const name = label.toLowerCase()
  return (
    <div className="stepper">
      <button type="button" className="option-button" aria-label={`Smaller ${name}`} disabled={atMin} onClick={() => onStep(-1)}>
        −
      </button>
      <output aria-label={label}>{text}</output>
      <button type="button" className="option-button" aria-label={`Larger ${name}`} disabled={atMax} onClick={() => onStep(1)}>
        +
      </button>
    </div>
  )
}
