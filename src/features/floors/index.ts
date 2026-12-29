import type { FeatureDef } from '../../core/types'
import { FloorsLayer } from './FloorsLayer'

export const floorsFeature: FeatureDef = {
  tools: [{ id: 'floor', label: 'Floor', hotkey: '5' }],
  Layer: FloorsLayer,
}
