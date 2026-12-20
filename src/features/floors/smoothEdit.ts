// v46 (SPEC v46 rules 9, 10, 12): a floor's or a flat roof's points switched between Smooth and Sharp, one at a time
// (a double-click on its handle) or all at once (the card), each one undo step. Refused, with nothing changed, where
// the curves they give would cross or leave the lot; a pitched roof is refused outright.
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from '../roofs/edit'
import { storedSmooth } from '../roofs/smoothPoints'
import { FLOOR_CROSSES, curvesOnLot, isFloorOutline } from './floorOutline'

export const FLAT_ROOFS_ONLY = 'Flat roofs only'

export type SmoothPart = 'floor' | 'roof'

/** Point `index` Smooth when it was Sharp, Sharp when it was Smooth. */
export const switchedAt = (smooth: readonly boolean[] | undefined, count: number, index: number): boolean[] =>
  Array.from({ length: count }, (_, i) => (i === index ? !smooth?.[i] : !!smooth?.[i]))

/** The part with `next` for its Smooth points, as one undo step named `label`; whether it changed. */
function commitSmooth(kind: SmoothPart, id: Id, label: string, next: (count: number, smooth: readonly boolean[] | undefined) => boolean[]): boolean {
  const { doc, commit } = useHouse.getState()
  const toast = useUI.getState().toast
  if (kind === 'roof') {
    const roof = doc.roofs[id]
    if (!roof) return false
    if (roof.style !== 'flat') {
      toast(FLAT_ROOFS_ONLY)
      return false
    }
    const smooth = storedSmooth(next(roof.nodes.length, roof.smooth))
    if (JSON.stringify(smooth ?? null) === JSON.stringify(roof.smooth ?? null)) return false
    const to = { ...roof, smooth }
    if (!smooth) delete to.smooth
    commitRoof(label, roof, to)
    return useHouse.getState().doc !== doc
  }
  const floor = doc.floors[id]
  if (!floor) return false
  const smooth = storedSmooth(next(floor.nodes.length, floor.smooth))
  if (JSON.stringify(smooth ?? null) === JSON.stringify(floor.smooth ?? null)) return false
  const to = { ...floor, smooth }
  if (!isFloorOutline(to)) {
    toast(FLOOR_CROSSES)
    return false
  }
  if (!curvesOnLot(doc, to)) {
    toast(OFF_LOT)
    return false
  }
  commit(label, (draft) => {
    if (smooth) draft.floors[id].smooth = smooth
    else delete draft.floors[id].smooth
  })
  return true
}

/** Rule 10: point `index` switched, "Smooth point" or "Sharp point". */
export function switchSmoothPoint(kind: SmoothPart, id: Id, index: number): boolean {
  const part = kind === 'roof' ? useHouse.getState().doc.roofs[id] : useHouse.getState().doc.floors[id]
  if (!part || index < 0 || index >= part.nodes.length) return false
  const label = part.smooth?.[index] ? 'Sharp point' : 'Smooth point'
  return commitSmooth(kind, id, label, (count, smooth) => switchedAt(smooth, count, index))
}

/** Rule 12: every point Smooth ("All points smooth") or Sharp ("All points sharp"). */
export function setAllSmooth(kind: SmoothPart, id: Id, value: boolean): boolean {
  return commitSmooth(kind, id, value ? 'All points smooth' : 'All points sharp', (count) => Array.from({ length: count }, () => value))
}
