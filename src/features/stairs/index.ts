// The stairs feature's public face.
import type { FeatureDef } from '../../core/types'
import { SelectedStairOptions, StairOptions } from './StairOptions'
import { StairsLayer } from './StairsLayer'

export const stairsFeature: FeatureDef = {
  tools: [{ id: 'stair', label: 'Stair', hotkey: '9', Options: StairOptions }],
  Layer: StairsLayer,
  selectionOptions: { stair: { label: 'Stair', Options: SelectedStairOptions } },
}
