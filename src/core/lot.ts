// v19: the lot is the doc's (SPEC v19 rule 4). Every reader of its size goes through these, given the doc (or the
// house view, or anything holding a lot): pure code never reads the store for it.
import { LOT_DEFAULT, LOT_MAX, LOT_MIN, LOT_STEP } from './constants'
import type { HouseDoc, Lot, Vec2 } from './types'

/** Anything that carries a lot: the doc, the house view, or a bare `{ lot }`. */
export type HasLot = Pick<HouseDoc, 'lot'>

/** a new project's */
export const DEFAULT_LOT: Lot = Object.freeze({ w: LOT_DEFAULT, d: LOT_DEFAULT })

/** The lot's size. A doc built by hand without one (older tests, partial docs) has the 24 m lot every save before v15 had. */
export const lotOf = (doc: HasLot): Lot => doc.lot ?? DEFAULT_LOT

/** Half the lot each way: the lot spans x in [-x, x] and z in [-z, z]. */
export function lotHalf(doc: HasLot): { x: number; z: number } {
  const { w, d } = lotOf(doc)
  return { x: w / 2, z: d / 2 }
}

/** Whether the point is on the lot; its edge is on it, within `slack`. */
export function onLot(doc: HasLot, p: Vec2, slack = 1e-6): boolean {
  const half = lotHalf(doc)
  return Math.abs(p.x) <= half.x + slack && Math.abs(p.z) <= half.z + slack
}

/** The nearest point on the lot. */
export function clampToLot(doc: HasLot, p: Vec2): Vec2 {
  const half = lotHalf(doc)
  return { x: Math.min(half.x, Math.max(-half.x, p.x)), z: Math.min(half.z, Math.max(-half.z, p.z)) }
}

/** The lot's outline, as its block and bands are drawn: from (-x, -z), turning +x toward +z. */
export function lotSquare(doc: HasLot): Vec2[] {
  const half = lotHalf(doc)
  return [
    { x: -half.x, z: -half.z },
    { x: half.x, z: -half.z },
    { x: half.x, z: half.z },
    { x: -half.x, z: half.z },
  ]
}

/** The lot's half-diagonal: the furthest a point on it lies from the centre. */
export function lotReach(doc: HasLot): number {
  const half = lotHalf(doc)
  return Math.hypot(half.x, half.z)
}

/** The longer side of the lot. */
export function lotSpan(doc: HasLot): number {
  const { w, d } = lotOf(doc)
  return Math.max(w, d)
}

/** A side length up to the next LOT_STEP (a hair over a step stays on it). */
export const ceilToLotStep = (metres: number): number => Math.ceil(Math.round((metres / LOT_STEP) * 1e6) / 1e6) * LOT_STEP

/** One side held to LOT_MIN..LOT_MAX and to at least `least` (still capped at LOT_MAX). */
export const clampLotSide = (metres: number, least = LOT_MIN): number => Math.min(LOT_MAX, Math.max(LOT_MIN, least, metres))
