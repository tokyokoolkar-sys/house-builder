// v46 (SPEC v46 rules 9, 10, 12): a floor's or a flat roof's points switched between Smooth and Sharp, one at a time
// (a double-click on its handle) or all at once (the card), each one undo step. Refused, with nothing changed, where
// the curves they give would cross or leave the lot; a pitched roof is refused outright.
import { OFF_LOT } from '../../core/pullEdge'
import { editEach, patched, type Ids } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Id, RoofShape } from '../../core/types'
import { closingError } from '../roofs/draft'
import { storedSmooth } from '../roofs/smoothPoints'
import { FLOOR_CROSSES, curvesOnLot, isFloorOutline } from './floorOutline'

export const FLAT_ROOFS_ONLY = 'Flat roofs only'

export type SmoothPart = 'floor' | 'roof'

/** Point `index` Smooth when it was Sharp, Sharp when it was Smooth. */
export const switchedAt = (smooth: readonly boolean[] | undefined, count: number, index: number): boolean[] =>
  Array.from({ length: count }, (_, i) => (i === index ? !smooth?.[i] : !!smooth?.[i]))

/** Changes one floor or flat roof, or several, each as `edit` says of it (editEach); whether any changed. */
export function editParts(kind: SmoothPart, label: string, ids: Ids, edit: <Part extends FloorShape | RoofShape>(own: Part, doc: HouseDoc) => Part | string): boolean {
  if (kind === 'floor') return editEach(label, 'floor', ids, edit).length > 0
  return editEach(label, 'roof', ids, (own, doc) => (own.style === 'flat' ? edit(own, doc) : FLAT_ROOFS_ONLY)).length > 0
}

/** Why it cannot have this outline, or null. */
function outlineProblem(kind: SmoothPart, part: FloorShape | RoofShape, doc: HouseDoc): string | null {
  if (kind === 'roof') return closingError(part.nodes, 'flat', (part as RoofShape).bulges, part.smooth)
  if (!isFloorOutline(part)) return FLOOR_CROSSES
  return curvesOnLot(doc, part) ? null : OFF_LOT
}

/** Each with `next` for its Smooth points, as one undo step named `label`; whether any changed. */
const commitSmooth = (kind: SmoothPart, ids: Ids, label: string, next: (count: number, smooth: readonly boolean[] | undefined) => boolean[]): boolean =>
  editParts(kind, label, ids, (own, doc) => {
    const smooth = storedSmooth(next(own.nodes.length, own.smooth))
    if (JSON.stringify(smooth ?? null) === JSON.stringify(own.smooth ?? null)) return own
    const to = patched(own, { smooth } as Partial<typeof own>)
    return outlineProblem(kind, to, doc) ?? to
  })

/** Rule 10: point `index` switched, "Smooth point" or "Sharp point". */
export function switchSmoothPoint(kind: SmoothPart, id: Id, index: number): boolean {
  const part = kind === 'roof' ? useHouse.getState().doc.roofs[id] : useHouse.getState().doc.floors[id]
  if (!part || index < 0 || index >= part.nodes.length) return false
  const label = part.smooth?.[index] ? 'Sharp point' : 'Smooth point'
  return commitSmooth(kind, id, label, (count, smooth) => switchedAt(smooth, count, index))
}

/** Rule 12: every point Smooth ("All points smooth") or Sharp ("All points sharp"). */
export function setAllSmooth(kind: SmoothPart, ids: Ids, value: boolean): boolean {
  return commitSmooth(kind, ids, value ? 'All points smooth' : 'All points sharp', (count) => Array.from({ length: count }, () => value))
}
