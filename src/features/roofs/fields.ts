// The values of a roof as card fields and arrows: which a style has, their ranges and labels, and
// what changing one does to the roof. Pure.
import {
  DORMER_FRONT_MAX,
  DORMER_FRONT_MIN,
  DORMER_WIDTH_MAX,
  DORMER_WIDTH_MIN,
  MANSARD_OVERHANG_MAX,
  ROOF_BASE_OFFSET_MAX,
  ROOF_OVERHANG_MAX,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
  ROOF_SLAB_MAX,
  ROOF_SLAB_MIN,
} from '../../core/constants'
import type { RoofShape, RoofStyle } from '../../core/types'
import { DEGREE_STEPS, METRE_STEPS, type ValueRule } from '../../scene/arrowMath'
import { withConePitch, withOverhang, withSlopePitch } from './handles'

export type FieldKey = 'overhang' | 'baseOffset' | 'slabThickness' | 'pitchDeg' | 'pitchDegB'

/** Ranges and steps, shared by a field and the arrow of the same value. */
const OVERHANG_RULE: ValueRule = { min: 0, max: ROOF_OVERHANG_MAX, ...METRE_STEPS }
export const BASE_RULE: ValueRule = { min: -ROOF_BASE_OFFSET_MAX, max: ROOF_BASE_OFFSET_MAX, ...METRE_STEPS }
export const THICKNESS_RULE: ValueRule = { min: ROOF_SLAB_MIN, max: ROOF_SLAB_MAX, ...METRE_STEPS }
export const PITCH_RULE: ValueRule = { min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, ...DEGREE_STEPS }
export const DORMER_WIDTH_RULE: ValueRule = { min: DORMER_WIDTH_MIN, max: DORMER_WIDTH_MAX, ...METRE_STEPS }
export const DORMER_FRONT_RULE: ValueRule = { min: DORMER_FRONT_MIN, max: DORMER_FRONT_MAX, ...METRE_STEPS }
const MANSARD_OVERHANG_RULE: ValueRule = { min: 0, max: MANSARD_OVERHANG_MAX, ...METRE_STEPS }
/**
 * v17: a mansard's overhang stays small, so the steep slope stays under the break (SPEC v17 rule 11). The card and the arrow both ask
 * here: with the common range the arrow's label ran on to 2 m while the roof had stopped.
 */
export const overhangRule = (style: RoofStyle): ValueRule => (style === 'mansard' ? MANSARD_OVERHANG_RULE : OVERHANG_RULE)

export const metres = (value: number): string => `${value.toFixed(2)} m`
/** whole degrees read whole; a Shift-dragged tenth reads as one */
export const degrees = (value: number): string => `${Number(value.toFixed(1))}°`

interface FieldSpec {
  label: string
  rule: ValueRule
  format: (value: number) => string
}

const FIELDS: Record<FieldKey, FieldSpec> = {
  overhang: { label: 'Overhang', rule: OVERHANG_RULE, format: metres },
  baseOffset: { label: 'Above walls', rule: BASE_RULE, format: metres },
  slabThickness: { label: 'Thickness', rule: THICKNESS_RULE, format: metres },
  pitchDeg: { label: 'Pitch', rule: PITCH_RULE, format: degrees },
  pitchDegB: { label: 'Pitch B', rule: PITCH_RULE, format: degrees },
}

/** The range of each, whatever the style. */
export const FIELD_RULES: Record<FieldKey, ValueRule> = {
  overhang: OVERHANG_RULE,
  baseOffset: BASE_RULE,
  slabThickness: THICKNESS_RULE,
  pitchDeg: PITCH_RULE,
  pitchDegB: PITCH_RULE,
}

/** The fields a style's card shows, in order; a gable's two pitches are A and B, and so are a butterfly's. */
export function fieldsFor(style: RoofStyle): (FieldSpec & { key: FieldKey })[] {
  const keys: FieldKey[] =
    style === 'flat'
      ? ['overhang', 'baseOffset', 'slabThickness']
      : style === 'mansard'
        ? // v17: a mansard's pitches and break are on its own card (MansardOptions), its lower pitch going steeper.
          ['overhang', 'baseOffset']
        : style === 'cone' || style === 'shed' || style === 'hip'
          ? ['overhang', 'baseOffset', 'pitchDeg']
          : ['overhang', 'baseOffset', 'pitchDeg', 'pitchDegB']
  return keys.map((key) => ({
    key,
    ...FIELDS[key],
    ...(key === 'overhang' ? { rule: overhangRule(style) } : {}),
    label: (style === 'gable' || style === 'butterfly') && key === 'pitchDeg' ? 'Pitch A' : FIELDS[key].label,
  }))
}

/** The roof with one field changed; the overhang is that of edge `edge` (every edge of a cone). */
export function withField(roof: RoofShape, key: FieldKey, value: number, edge: number): RoofShape {
  switch (key) {
    case 'overhang':
      return withOverhang(roof, edge, value)
    case 'pitchDeg':
      // A shed and a hip have one pitch, as a cone has: B follows it.
      return roof.style === 'gable' || roof.style === 'butterfly' ? withSlopePitch(roof, 0, value) : withConePitch(roof, value)
    case 'pitchDegB':
      return withSlopePitch(roof, 1, value)
    default:
      return { ...roof, [key]: value }
  }
}
