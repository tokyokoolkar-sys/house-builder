// What the side arrows of roofs, floors and voids share (SPEC v9 Q5): the value is how far the side has been pulled
// out from where it stood when the drag began, so it starts at 0. Pure.
import { lotSpan, type HasLot } from '../core/lot'
import { formatMetres } from '../features/walls/label'
import { METRE_STEPS, type ValueRule } from './arrowMath'

/** A pull out (positive) or in, up to the lot's longer side; the lot's edge and the outline's own rules stop it sooner. */
export const pullRule = (lot: HasLot): ValueRule => ({ min: -lotSpan(lot), max: lotSpan(lot), ...METRE_STEPS })

/** "+0.35 m" out, "-0.2 m" in, "0 m" back where it began. */
export const formatPull = (pull: number): string => `${pull > 0 ? '+' : ''}${formatMetres(pull)}`
