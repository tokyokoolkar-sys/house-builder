// Shared building blocks for the tools' Options components, so every options
// card looks and behaves the same. A plain <input type="range"> or "checkbox"
// inside the card is already styled.
import type { ReactNode } from 'react'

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
