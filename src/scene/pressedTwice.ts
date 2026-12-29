// v57: what a double-click on a handle (a finger's double tap) counts by. The first click of one may have landed on something else:
// it selected the wall whose handle the second then met, or added the very point it met.
import { useRef } from 'react'
import { useHouse } from '../core/store'
import type { HouseDoc } from '../core/types'

/** The two presses of a double-click come closer together than this. */
const PAIR_MS = 700

interface Press {
  index: number
  doc: HouseDoc
  at: number
}

/**
 * `press` on each press of the handle, `twice` on its double-click: true only when the handle had both presses and the house is as it
 * was at the first. One hook may serve several handles, told apart by `index`; one keyed by an index may be another's from before, whose
 * press is then too old to count.
 */
export function usePressedTwice() {
  const last = useRef<Press | null>(null)
  const before = useRef<Press | null>(null)
  return {
    press: (index = 0) => {
      before.current = last.current
      last.current = { index, doc: useHouse.getState().doc, at: performance.now() }
    },
    twice: (index = 0): boolean => {
      const presses = [before.current, last.current]
      before.current = null
      last.current = null
      const { doc } = useHouse.getState()
      return presses.every((one) => one !== null && one.index === index && one.doc === doc && performance.now() - one.at <= PAIR_MS)
    },
  }
}
