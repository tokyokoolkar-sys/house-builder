// v36: the cell editor's typed numbers (SPEC v36 rule 13: typed values settle on Enter or leaving the field). While the
// field has focus its text is a draft that changes nothing; Enter or leaving it settles the number, rounded to its step
// and pulled into range (never per keystroke); Escape puts the old value back; the arrow keys step it.
import { fieldValue, type FieldRule } from '../../../hud/fieldValue'

interface Field {
  value: number
  rule: FieldRule
  /** a new value: rounded, in range, and not the value it was */
  onCommit: (value: number) => void
  /** the draft while typing; null while the field shows its value */
  draft: string | null
  setDraft: (draft: string | null) => void
}

type Key = { key: string; preventDefault(): void; stopPropagation(): void; currentTarget: { blur(): void; dataset: DOMStringMap } }
type Blur = { currentTarget: { dataset: DOMStringMap } }

/** The value as the field shows it: at most the step's decimals, no trailing zeros. */
export function shownNumber(value: number, rule: FieldRule): string {
  const decimals = Math.max(0, Math.ceil(-Math.log10(rule.step) - 1e-9))
  return String(Number(value.toFixed(decimals)) + 0)
}

export function numberHandlers({ value, rule, onCommit, draft, setDraft }: Field) {
  const settle = (text: string) => {
    setDraft(null)
    const next = fieldValue(text, rule)
    if (next !== null && next !== value) onCommit(next)
  }
  return {
    onFocus: () => setDraft(shownNumber(value, rule)),
    onChange: (text: string) => setDraft(text),
    onKeyDown: (event: Key) => {
      if (event.key === 'Enter') event.currentTarget.blur()
      else if (event.key === 'Escape') {
        // Only the draft goes; the editor stays open (Esc outside a field closes it).
        event.stopPropagation()
        event.currentTarget.dataset.cancelled = 'true'
        setDraft(null)
        event.currentTarget.blur()
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault()
        const base = draft === null ? value : (fieldValue(draft, rule) ?? value)
        const next = fieldValue(String(base + (event.key === 'ArrowUp' ? rule.step : -rule.step)), rule)
        if (next !== null) {
          setDraft(shownNumber(next, rule))
          if (next !== value) onCommit(next)
        }
      }
    },
    onBlur: (event: Blur) => {
      const cancelled = event.currentTarget.dataset.cancelled === 'true'
      delete event.currentTarget.dataset.cancelled
      if (cancelled || draft === null) setDraft(null)
      else settle(draft)
    },
  }
}
