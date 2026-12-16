// v37 prototype (?bar): what a size typed into a label on the object asks for. Pure.
import type { FieldRule } from '../../hud/fieldValue'

/** A number and the unit typed after it, if any: "1.5", "1,5 m", "150 cm". */
function amount(text: string): { value: number; unit: 'm' | 'cm' | null } | null {
  const match = /^\s*(-?[\d.,]+)\s*(cm|m)?\s*$/i.exec(text)
  if (!match) return null
  const cleaned = match[1].replace(',', '.')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  const unit = match[2]?.toLowerCase()
  return { value: Number(cleaned), unit: unit === 'm' || unit === 'cm' ? unit : null }
}

/** Rounded to the rule's step and held in its range, as a card's field does. */
function held(metres: number, { min, max, step }: FieldRule): number {
  const rounded = Math.round(metres / step) * step
  return Number(Math.min(max, Math.max(min, rounded)).toFixed(6)) + 0
}

/** A length in metres: "1.5", "1,5", "1.5 m", or "150 cm". Null when it is no number. */
export function typedMetres(text: string, rule: FieldRule): number | null {
  const typed = amount(text)
  if (!typed) return null
  return held(typed.unit === 'cm' ? typed.value / 100 : typed.value, rule)
}

/**
 * A thickness, which the label shows in centimetres: "15" and "15 cm" are 15 cm, "0.15 m" is too. A bare number under 1
 * reads as metres ("0.2"), since no wall is under a centimetre thick.
 */
export function typedCentimetres(text: string, rule: FieldRule): number | null {
  const typed = amount(text)
  if (!typed) return null
  const metres = typed.unit === 'm' ? typed.value : typed.unit === 'cm' || typed.value >= 1 ? typed.value / 100 : typed.value
  return held(metres, rule)
}
