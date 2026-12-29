// v19: editing the lot's size (SPEC v19 rule 4), one undo step per change.
import { LOT_MAX, LOT_MIN } from '../../core/constants'
import { lotOf } from '../../core/lot'
import { settleLot } from '../../core/minLot'
import { useHouse } from '../../core/store'
import type { Lot } from '../../core/types'
import { sizeText } from '../../scene/typedSize'

/** What the number of an edge that goes no further says (SPEC v57 rule 13); null for one that does, whose size is enough. */
export function lotSays(value: number, least: number): string | null {
  if (value <= least) return `${sizeText(value)}, ${least > LOT_MIN ? 'what is built needs it' : 'the smallest there is'}`
  return value >= LOT_MAX ? `${sizeText(value)}, the largest there is` : null
}

/**
 * Sets the lot's width and/or depth, each rounded to the 0.5 m step and held to the smallest lot..LOT_MAX
 * (core/minLot `settleLot`), as one undo step, "Lot size". A side given as no number is left as it is; nothing is
 * committed when the lot would not change. A doc without a lot is taken as 24 × 24.
 */
export function setLotSize(want: Partial<Lot>): void {
  const { doc, commit } = useHouse.getState()
  const now = lotOf(doc)
  const next = settleLot(doc, want)
  if (next.w === now.w && next.d === now.d) return
  commit('Lot size', (draft) => {
    draft.lot = next
  })
}
