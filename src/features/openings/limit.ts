// How high an opening may reach: its wall's own top, wherever it stands (v6: the slab above rests on that top).
import { bottomOf, wallTop } from '../../core/levels'
import type { HouseDoc, Wall } from '../../core/types'
import { lowestTopOver, raisedTop } from '../walls/toRoof'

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
 * The highest an opening spanning `from` to `to` along the wall may reach. v15: on an "up to roof" wall, the lowest
 * the raised top comes over that span, when that is above the wall's own top (SPEC v15 rule 18).
 */
export function openingTopOver(doc: HouseDoc, wall: Wall, from: number, to: number): number {
  const own = openingTopFor(doc, wall)
  const raised = raisedTop(doc, wall)
  return raised ? Math.max(own, Math.round(lowestTopOver(raised, from, to) * 1e6) / 1e6) : own
}

// v44: overLimit and overLimitText read where an opening stands (its top on the highest storey it reaches), so they
// live in stand.ts with the other standing rules.
