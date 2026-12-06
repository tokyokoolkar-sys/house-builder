// What a number field's typed text asks for (SPEC v7 Q3). Pure.

/** What a number field accepts: its range, and the step its value is rounded to and its buttons move by. */
export interface FieldRule {
  min: number
  max: number
  step: number
}

/**
 * The value typed text asks for: a number ("3", "3.2", "3,2", "3.2 m", "35°"), rounded to the step,
 * held in the range. Null when the text is not a number, so the old value comes back.
 */
export function fieldValue(text: string, { min, max, step }: FieldRule): number | null {
  const cleaned = text.trim().replace(',', '.').replace(/\s*(m|°|deg)$/i, '')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  const rounded = Math.round(Number(cleaned) / step) * step
  return Number(Math.min(max, Math.max(min, rounded)).toFixed(6)) + 0
}
