// v19: editing the lot's size (SPEC v19 rule 4), one undo step per change.
import { LOT_STEP } from '../../core/constants'
import { settleLot } from '../../core/minLot'
import { useHouse } from '../../core/store'
import type { Lot } from '../../core/types'

/** A side one LOT_STEP up or down from `metres`, landing on the 0.5 m steps (a side off them goes to the next one). */
export function stepLotSide(metres: number, direction: 1 | -1): number {
  const steps = metres / LOT_STEP
  const onStep = Math.abs(steps - Math.round(steps)) < 1e-6
  const next = onStep ? Math.round(steps) + direction : direction > 0 ? Math.ceil(steps) : Math.floor(steps)
  return Math.round(next * LOT_STEP * 1e6) / 1e6
}

/**
 * Sets the lot's width and/or depth, held to LOT_MIN..LOT_MAX and never smaller than what is built plus its margin
 * (core/minLot `settleLot`), as one undo step, "Lot size". Nothing is committed when the lot would not change.
 */
export function setLotSize(want: Partial<Lot>): void {
  const { doc, commit } = useHouse.getState()
  const next = settleLot(doc, { ...doc.lot, ...want })
  if (next.w === doc.lot.w && next.d === doc.lot.d) return
  commit('Lot size', (draft) => {
    draft.lot = next
  })
}
