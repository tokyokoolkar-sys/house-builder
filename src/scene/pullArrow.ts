// What the side arrows of roofs, floors and voids share (SPEC v9 Q5): the value is how far the side has been pulled
// out from where it stood when the drag began, so it starts at 0. Pure.
import { lotSpan, type HasLot } from '../core/lot'
import type { Vec2 } from '../core/types'
import type { ArrowNumber } from './ArrowHandle'
import { METRE_STEPS, type ValueRule } from './arrowMath'
import { sizeText } from './typedSize'

/** A pull out (positive) or in, up to the lot's longer side; the lot's edge and the outline's own rules stop it sooner. */
export const pullRule = (lot: HasLot): ValueRule => ({ min: -lotSpan(lot), max: lotSpan(lot), ...METRE_STEPS })

/** v57 (SPEC v57 rules 14 and 16): how far an outline reaches in from the middle of a side, square to it: what a pull there changes. */
export const acrossFrom = (ring: readonly Vec2[], at: Vec2, out: Vec2): number => Math.max(...ring.map((p) => (at.x - p.x) * out.x + (at.z - p.z) * out.z))

/** an outline of more sides than this says a side's size only while its arrow is pointed at (SPEC v57 rule 15) */
const SIDES = 4

/** The number at a side: how far it is across from there. Typed, that side goes there. */
export const sideNumber = (across: number, sides: number, lot: HasLot): ArrowNumber => ({
  word: 'Across',
  of: (pull) => across + pull,
  to: (size) => size - across,
  format: sizeText,
  rule: { min: 0, max: lotSpan(lot), step: METRE_STEPS.fineStep },
  quiet: sides > SIDES,
})
