// v34 (SPEC v34 rule 9): the glass unit the opening tool gives the next opening it makes: the last one picked on an
// opening's card in this page, Double before any is picked. Plain state, read by placeOpeningAt; a held glass's unit
// (heldGlass.ts) wins over it while it is held.
import { create } from 'zustand'
import type { GlassUnit } from '../../core/types'

/** the first unit in a page (SPEC v34 rule 9) */
export const FIRST_UNIT: GlassUnit = { kind: 'double' }

export const useLastUnit = create<{ unit: GlassUnit }>()(() => ({ unit: FIRST_UNIT }))

export const rememberUnit = (unit: GlassUnit): void => useLastUnit.setState({ unit: { ...unit } })
