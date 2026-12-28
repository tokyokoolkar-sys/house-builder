// The stairs feature's public face. v55: no cards; the tool has the strip and a selected stair its bar (features/bar).
import type { FeatureDef } from '../../core/types'
import { StairsLayer } from './StairsLayer'

export const stairsFeature: FeatureDef = {
  tools: [{ id: 'stair', label: 'Stair', hotkey: '9' }],
  Layer: StairsLayer,
}
