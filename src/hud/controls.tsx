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
