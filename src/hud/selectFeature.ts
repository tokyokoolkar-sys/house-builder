import type { FeatureDef } from '../core/types'
import { SelectLayer } from './SelectLayer'

export const selectFeature: FeatureDef = {
  tools: [{ id: 'select', label: 'Select', hotkey: '1' }],
  Layer: SelectLayer,
}
