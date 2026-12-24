// v23 (SPEC v23 X3): the Site card's Street and Wind rows. The rules are pure functions the tests call (the repo's tests
// have no DOM to click); each press is one undo step.
import { useHouse } from '../../core/store'
import { STREET_STYLES, styleOf, withStyle } from '../../core/streetStyle'
import type { Site, StreetContext, StreetSide, StreetStyle } from '../../core/types'

/** The four sides in the order the card shows them, named as seen in Plan. */
export const STREET_SIDE_LABELS: readonly { side: StreetSide; label: string }[] = [
  { side: 'top', label: 'Top' },
  { side: 'right', label: 'Right' },
  { side: 'bottom', label: 'Bottom' },
  { side: 'left', label: 'Left' },
]

/** The eight winds, true compass bearings the wind comes from. */
export const WIND_BEARINGS: readonly { bearing: number; label: string }[] = [
  { bearing: 0, label: 'N' },
  { bearing: 45, label: 'NE' },
  { bearing: 90, label: 'E' },
  { bearing: 135, label: 'SE' },
  { bearing: 180, label: 'S' },
  { bearing: 225, label: 'SW' },
  { bearing: 270, label: 'W' },
  { bearing: 315, label: 'NW' },
]

/** A new context's wind: from the south-west. */
export const DEFAULT_WIND = 225
export const STREETS_MAX = 2

/** A fresh seed, 0..2^31-1. */
export const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31)

/**
 * A press on a side: it goes if it was on; otherwise it is added, and with two already on, the oldest (first) goes.
 * An empty list means no street.
 */
export function toggleStreet(streets: readonly StreetSide[], side: StreetSide): StreetSide[] {
  if (streets.includes(side)) return streets.filter((s) => s !== side)
  return [...streets, side].slice(-STREETS_MAX)
}

/** The site after a press on a side: no sides left = no context; a first side makes one with a random seed and the SW wind. */
export function siteWithStreet(site: Site, side: StreetSide, seed: () => number = randomSeed): Site {
  const streets = toggleStreet(site.context?.streets ?? [], side)
  if (streets.length === 0) {
    const bare = { ...site }
    delete bare.context
    return bare
  }
  const context: StreetContext = site.context ? { ...site.context, streets } : { streets, seed: seed(), wind: DEFAULT_WIND }
  return { ...site, context }
}

/** Toggles a street side, as one "Street" step. */
export function pressStreet(side: StreetSide): void {
  const next = siteWithStreet(useHouse.getState().doc.site, side)
  useHouse.getState().commit('Street', (draft) => {
    draft.site = next
  })
}

/** A new seed for the neighbours, as one "Shuffle street" step; nothing without a context. */
export function shuffleStreet(seed: () => number = randomSeed): void {
  const { doc, commit } = useHouse.getState()
  const context = doc.site.context
  if (!context) return
  const next = { ...context, seed: seed() }
  commit('Shuffle street', (draft) => {
    draft.site = { ...draft.site, context: next }
  })
}

/** The wind's compass bearing, as one "Wind" step; nothing without a context, or when it already blows from there. */
export function setWind(bearing: number): void {
  const { doc, commit } = useHouse.getState()
  const context = doc.site.context
  if (!context || context.wind === bearing) return
  commit('Wind', (draft) => {
    draft.site = { ...draft.site, context: { ...context, wind: bearing } }
  })
}

const STYLE_NAMES: Record<StreetStyle, string> = { suburb: 'Suburb', dutch: 'Dutch row', japanese: 'Japanese street', village: 'Village lane' }
/** v53 (SPEC v53 rule 43): the kinds of street in the order the card shows them. */
export const STREET_STYLE_LABELS: readonly { style: StreetStyle; label: string }[] = STREET_STYLES.map((style) => ({ style, label: STYLE_NAMES[style] }))

/** The street's style, as one "Street style" step; nothing without a context, or when it is already that style. */
export function setStreetStyle(style: StreetStyle): void {
  const { doc, commit } = useHouse.getState()
  const context = doc.site.context
  if (!context || styleOf(context) === style) return
  const next = withStyle(context, style)
  commit('Street style', (draft) => {
    draft.site = { ...draft.site, context: next }
  })
}

/**
 * v47 (SPEC v47 rule 14): the street's hex tiling, as one step; nothing without a context, or when it already draws
 * so. On is stored as no value (rule 1).
 */
export function setStreetHex(on: boolean): void {
  const { doc, commit } = useHouse.getState()
  const context = doc.site.context
  if (!context || (context.hex ?? true) === on) return
  const next: StreetContext = { ...context }
  if (on) delete next.hex
  else next.hex = false
  commit(on ? 'Street hex tiling on' : 'Street hex tiling off', (draft) => {
    draft.site = { ...draft.site, context: next }
  })
}
