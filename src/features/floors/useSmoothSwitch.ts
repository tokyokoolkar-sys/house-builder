// v46 (SPEC v46 rule 10): a double-click on a point's handle (a finger's double tap) switches it Smooth or Sharp.
import { useRef } from 'react'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { switchSmoothPoint, type SmoothPart } from './smoothEdit'

/** The two presses of a double-click come closer together than this. */
const PAIR_MS = 700

interface Press {
  doc: HouseDoc
  at: number
}

/**
 * `press` on each press of the handle, `twice` on its double-click. It switches only when this handle had both presses
 * and the house is as it was at the first: a double-click whose first click did something else (added this very point
 * with the +, moved it) switches nothing. Handles are keyed by index, so a press on another point that once had this
 * index is too old to count.
 */
export function useSmoothSwitch(kind: SmoothPart, id: Id, index: number) {
  const last = useRef<Press | null>(null)
  const before = useRef<Press | null>(null)
  return {
    press: () => {
      before.current = last.current
      last.current = { doc: useHouse.getState().doc, at: performance.now() }
    },
    twice: () => {
      const first = before.current
      before.current = null
      last.current = null
      if (!first || performance.now() - first.at > PAIR_MS || first.doc !== useHouse.getState().doc) return
      switchSmoothPoint(kind, id, index)
    },
  }
}
