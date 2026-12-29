import type { FeatureDef } from '../../core/types'
import { FloorOptions } from './FloorOptions'
import { FloorsLayer } from './FloorsLayer'

export const floorsFeature: FeatureDef = {
  tools: [{ id: 'floor', label: 'Floor', hotkey: '5', Options: FloorOptions }],
  Layer: FloorsLayer,
}
