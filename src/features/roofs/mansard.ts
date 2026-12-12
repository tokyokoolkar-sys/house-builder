// A mansard's own values (SPEC v17 rule 11): what a roof becomes when it turns into one. Pure.
import {
  MANSARD_BREAK_DEFAULT,
  MANSARD_BREAK_MAX,
  MANSARD_BREAK_MIN,
  MANSARD_LOWER_DEFAULT,
  MANSARD_OVERHANG_MAX,
  MANSARD_PITCH_MAX,
  MANSARD_UPPER_DEFAULT,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
} from '../../core/constants'
import type { RoofShape } from '../../core/types'
import { DEGREE_STEPS, METRE_STEPS, type ValueRule } from '../../scene/arrowMath'

/**
 * v17: a roof turned into a mansard (SPEC v17 rule 11): every overhang pulled to at most MANSARD_OVERHANG_MAX, so the
 * steep slope stays under the break, and the mansard's own pitches and break at their defaults.
 */
export function asMansard(roof: RoofShape): RoofShape {
  return {
    ...roof,
    style: 'mansard',
    overhangs: roof.overhangs.map((overhang) => Math.min(overhang, MANSARD_OVERHANG_MAX)),
    pitchDeg: MANSARD_LOWER_DEFAULT,
    pitchDegB: MANSARD_LOWER_DEFAULT,
    pitchDegUpper: MANSARD_UPPER_DEFAULT,
    breakHeight: MANSARD_BREAK_DEFAULT,
  }
}

/** The mansard card's fields: its break (metres above the wall line) and its two pitches. */
export const BREAK_RULE: ValueRule = { min: MANSARD_BREAK_MIN, max: MANSARD_BREAK_MAX, ...METRE_STEPS }
export const LOWER_PITCH_RULE: ValueRule = { min: ROOF_PITCH_MIN, max: MANSARD_PITCH_MAX, ...DEGREE_STEPS }
export const UPPER_PITCH_RULE: ValueRule = { min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, ...DEGREE_STEPS }

/** The mansard with one of its own values changed; its lower pitch is the roof's pitch, and slope B follows it. */
export function withMansardValue(roof: RoofShape, key: 'breakHeight' | 'pitchDeg' | 'pitchDegUpper', value: number): RoofShape {
  if (key === 'pitchDeg') return { ...roof, pitchDeg: value, pitchDegB: value }
  return { ...roof, [key]: value }
}
