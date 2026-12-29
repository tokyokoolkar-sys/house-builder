// v57 (SPEC v57 rule 14): how the number at a handle reads, and what a typed one asks for. Pure.

/** "1.30 m" */
export const sizeText = (metres: number): string => `${(Math.round(metres * 100) / 100 + 0).toFixed(2)} m`
/** "15 cm", "12.5 cm": what a size is told in that always stays under a metre, as a thickness */
export const thinText = (metres: number): string => `${Number((metres * 100).toFixed(1))} cm`

/** What a number reads in; '' is a count. */
export type Unit = 'm' | 'cm' | '°' | ''

export const unitOf = (text: string): Unit => (/\d\s*(cm|m|°)(?![a-z])/i.exec(text)?.[1] as Unit | undefined) ?? ''

const DIGITS: Record<Unit, number> = { m: 3, cm: 1, '°': 1, '': 0 }

/** What the field begins with: the bare number, all of it where the label rounds. */
export const draftOf = (value: number, unit: Unit): string => String(Number((unit === 'cm' ? value * 100 : value).toFixed(DIGITS[unit])) + 0)

const LENGTHS: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1 }

/**
 * The value typed text asks for: a number with a comma or a point, and with or without its unit; a bare one is in the unit the label
 * reads in. Null when it is no number, or one of another sort.
 */
export function typedSize(text: string, unit: Unit): number | null {
  const [, number, said] = /^\s*([+-]?(?:\d+[.,]?\d*|[.,]\d+))\s*(mm|cm|m|°|deg)?\s*$/i.exec(text.replace('\u2212', '-')) ?? []
  if (number === undefined) return null
  const value = Number(number.replace(',', '.'))
  const asked = said?.toLowerCase()
  if (unit === '°') return asked === undefined || asked === '°' || asked === 'deg' ? value : null
  if (unit === '') return asked === undefined ? value : null
  if (asked === undefined) {
    // Nothing is thinner than a centimetre: "0.2" where the label says "15 cm" is 20 cm.
    return unit === 'cm' && Math.abs(value) >= 1 ? value * LENGTHS.cm : value
  }
  return asked in LENGTHS ? value * LENGTHS[asked] : null
}
