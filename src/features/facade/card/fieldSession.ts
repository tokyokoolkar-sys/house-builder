// v36 (SPEC v36 rule 11): how one of the pattern card's number boxes takes typing. What is typed is kept as text and
// never pulled into range while typing (the prototype clamped each keystroke, so "0.2" with a minimum of 0.02 could not
// be typed); it settles on Enter or leaving the box. Arrow keys step the value. Pure.
import { fieldValue, type FieldRule } from '../../../hud/fieldValue'

/** The box's state: null while it shows the value, else the text being typed. */
export type Draft = string | null

export type FieldEvent =
  | { type: 'focus' }
  | { type: 'type'; text: string }
  | { type: 'settle' }
  | { type: 'cancel' }
  | { type: 'step'; direction: 1 | -1 }

/** The next draft and, when the event settles a new value, that value (never the value it was). */
export function fieldStep(value: number, rule: FieldRule, draft: Draft, event: FieldEvent): { draft: Draft; commit: number | null } {
  switch (event.type) {
    case 'focus':
      return { draft: String(value), commit: null }
    case 'type':
      return { draft: event.text, commit: null }
    case 'cancel':
      return { draft: null, commit: null }
    case 'settle': {
      // Focused and left untouched: nothing to settle (the value may sit between steps).
      if (draft === String(value)) return { draft: null, commit: null }
      const next = draft === null ? null : fieldValue(draft, rule)
      return { draft: null, commit: next !== null && next !== value ? next : null }
    }
    case 'step': {
      // From what is typed when it reads as a number, else from the value.
      const from = (draft !== null ? fieldValue(draft, { ...rule, min: -Infinity, max: Infinity }) : null) ?? value
      const next = fieldValue(String(from + event.direction * rule.step), rule)
      return { draft: next === null ? draft : String(next), commit: next !== null && next !== value ? next : null }
    }
  }
}

/** How the card's numbers read: metres, degrees, a bare fraction. */
export const metres = (digits = 2) => (value: number) => `${value.toFixed(digits)} m`
export const degrees = (value: number) => `${Math.round(value * 10) / 10}°`
export const plain = (digits = 2) => (value: number) => value.toFixed(digits)
