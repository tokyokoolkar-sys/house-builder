// The measure feature's public face (SPEC v14 rule 12): a tool that draws nothing into the house.
import type { FeatureDef } from '../../core/types'
import { MeasureLayer } from './MeasureLayer'

export const measureFeature: FeatureDef = {
  tools: [{ id: 'measure', label: 'Measure', hotkey: 'M' }],
  Layer: MeasureLayer,
}
