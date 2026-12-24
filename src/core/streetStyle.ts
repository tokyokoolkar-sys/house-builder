// v53 (SPEC v53 rules 20, 21): the kinds of street, and which one a street is of.
import type { StreetContext, StreetStyle } from './types'

/** In the order the Site card shows them. The first is what a new street is, and is saved as no style. */
export const STREET_STYLES: readonly StreetStyle[] = ['suburb', 'dutch', 'japanese', 'village']

export const styleOf = (context: Pick<StreetContext, 'style'>): StreetStyle => context.style ?? STREET_STYLES[0]

/** The context with another style. */
export function withStyle(context: StreetContext, style: StreetStyle): StreetContext {
  const next: StreetContext = { ...context }
  if (style === STREET_STYLES[0]) delete next.style
  else next.style = style
  return next
}

/** What the five styles of saves v27 to v33 became; the ones not here, and a street with none, are the suburb. */
const BECAME = new Map<unknown, StreetStyle>([['japanese', 'japanese'], ['nordic', 'village']])

/** The style a saved street of this version has: whatever is not known is the suburb, never refused. */
export function savedStyle(value: unknown, version: number): StreetStyle {
  const known = version >= 34 ? STREET_STYLES.find((style) => style === value) : version >= 27 ? BECAME.get(value) : undefined
  return known ?? STREET_STYLES[0]
}
