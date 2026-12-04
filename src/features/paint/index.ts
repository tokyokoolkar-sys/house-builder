// The paint builder's public face. The registry imports only paintFeature.
import type { FeatureDef } from '../../core/types'
import { PaintLayer } from './PaintTool'
import { PaintOptions } from './PaintOptions'

export const paintFeature: FeatureDef = {
  tools: [{ id: 'paint', label: 'Paint', hotkey: '7', Options: PaintOptions }],
  Layer: PaintLayer,
}
