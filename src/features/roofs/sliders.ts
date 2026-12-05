// The settings a roof has, which styles use each, and their ranges.
import {
  ROOF_BASE_OFFSET_MAX,
  ROOF_OVERHANG_MAX,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
  ROOF_SLAB_MAX,
  ROOF_SLAB_MIN,
} from '../../core/constants'
import type { RoofShape, RoofStyle } from '../../core/types'
import type { SliderSpec } from './RoofSlider'

export type SettingKey = keyof Pick<RoofShape, 'overhang' | 'baseOffset' | 'pitchDeg' | 'slabThickness'>

const metres = (value: number) => `${value.toFixed(2)} m`

const SLIDERS: (SliderSpec & { key: SettingKey; styles: readonly RoofStyle[] })[] = [
  { key: 'overhang', label: 'Overhang', min: 0, max: ROOF_OVERHANG_MAX, step: 0.05, format: metres, styles: ['flat', 'gable', 'cone'] },
  {
    key: 'baseOffset',
    label: 'Base offset',
    min: -ROOF_BASE_OFFSET_MAX,
    max: ROOF_BASE_OFFSET_MAX,
    step: 0.05,
    format: metres,
    styles: ['flat', 'gable', 'cone'],
  },
  { key: 'pitchDeg', label: 'Pitch', min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, step: 1, format: (v) => `${v}°`, styles: ['gable', 'cone'] },
  { key: 'slabThickness', label: 'Slab thickness', min: ROOF_SLAB_MIN, max: ROOF_SLAB_MAX, step: 0.05, format: metres, styles: ['flat'] },
]

export const slidersFor = (style: RoofStyle) => SLIDERS.filter((slider) => slider.styles.includes(style))
