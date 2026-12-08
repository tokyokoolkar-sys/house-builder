// What the side arrows of roofs, floors and voids share (SPEC v9 Q5): the value is how far the side has been pulled
// out from where it stood when the drag began, so it starts at 0. Pure.
import { LOT_SIZE } from '../core/constants'
import { formatMetres } from '../features/walls/label'
import { METRE_STEPS, type ValueRule } from './arrowMath'

/** A pull out (positive) or in; the lot's edge and the outline's own rules stop it sooner. */
export const PULL_RULE: ValueRule = { min: -LOT_SIZE, max: LOT_SIZE, ...METRE_STEPS }

/** "+0.35 m" out, "-0.2 m" in, "0 m" back where it began. */
export const formatPull = (pull: number): string => `${pull > 0 ? '+' : ''}${formatMetres(pull)}`
