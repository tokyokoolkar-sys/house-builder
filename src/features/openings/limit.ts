// How high an opening may reach: its wall's own top, wherever it stands (v6: the slab above rests on that top).
import { bottomOf, wallTop } from '../../core/levels'
import type { HouseDoc, Opening, Wall } from '../../core/types'

/** float noise in a sum of heights */
const SAME = 1e-6

/** A limit as a toast or card names it: down to the centimetre, so that the number named can be reached. */
export const shownMetres = (metres: number): number => Math.floor(metres * 100 + SAME) / 100

/**
 * The highest an opening may reach, in metres from its wall's bottom (as its sill is): the wall's own top (tall walls:
 * their top). v13: a wall on a platform is that much shorter (SPEC v13 rule 11).
 */
export const openingTopFor = (doc: HouseDoc, wall: Wall): number => Math.round((wallTop(doc, wall) - bottomOf(wall)) * 1e6) / 1e6

/**
 * The limit an opening already stands above, or null. A later change (a lower wall) can leave one
 * there: it is not refused, only shown in red until an edit brings it down.
 */
export function overLimit(doc: HouseDoc, opening: Opening): number | null {
  const wall = doc.walls[opening.wallId]
  if (!wall) return null
  const limit = openingTopFor(doc, wall)
  return opening.sill + opening.height > limit + SAME ? limit : null
}

/** What the selected opening's card warns of, or null when the opening stands within its limit. */
export function overLimitText(doc: HouseDoc, opening: Opening): string | null {
  const limit = overLimit(doc, opening)
  return limit === null ? null : `Too tall here: lower it to ${shownMetres(limit)} m`
}
