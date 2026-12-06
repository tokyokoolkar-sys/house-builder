// The values of a roof as card fields and arrows: which a style has, their ranges and labels, and
// what changing one does to the roof. Pure.
import {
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
export const OVERHANG_RULE: ValueRule = { min: 0, max: ROOF_OVERHANG_MAX, ...METRE_STEPS }
export const BASE_RULE: ValueRule = { min: -ROOF_BASE_OFFSET_MAX, max: ROOF_BASE_OFFSET_MAX, ...METRE_STEPS }
export const THICKNESS_RULE: ValueRule = { min: ROOF_SLAB_MIN, max: ROOF_SLAB_MAX, ...METRE_STEPS }
export const PITCH_RULE: ValueRule = { min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, ...DEGREE_STEPS }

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
  baseOffset: { label: 'Base height', rule: BASE_RULE, format: metres },
  slabThickness: { label: 'Thickness', rule: THICKNESS_RULE, format: metres },
  pitchDeg: { label: 'Pitch', rule: PITCH_RULE, format: degrees },
  pitchDegB: { label: 'Pitch B', rule: PITCH_RULE, format: degrees },
}

/** The fields a style's card shows, in order; a gable's two pitches are A and B. */
export function fieldsFor(style: RoofStyle): (FieldSpec & { key: FieldKey })[] {
  const keys: FieldKey[] =
    style === 'flat'
      ? ['overhang', 'baseOffset', 'slabThickness']
      : style === 'cone'
        ? ['overhang', 'baseOffset', 'pitchDeg']
        : ['overhang', 'baseOffset', 'pitchDeg', 'pitchDegB']
  return keys.map((key) => ({
    key,
    ...FIELDS[key],
    label: style === 'gable' && key === 'pitchDeg' ? 'Pitch A' : FIELDS[key].label,
  }))
}

/** The roof with one field changed; the overhang is that of edge `edge` (every edge of a cone). */
export function withField(roof: RoofShape, key: FieldKey, value: number, edge: number): RoofShape {
  switch (key) {
    case 'overhang':
      return withOverhang(roof, edge, value)
    case 'pitchDeg':
      return roof.style === 'gable' ? withSlopePitch(roof, 0, value) : withConePitch(roof, value)
    case 'pitchDegB':
      return withSlopePitch(roof, 1, value)
    default:
      return { ...roof, [key]: value }
  }
}
