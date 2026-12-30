// The shapes feature's public face (SPEC v10). v57: what the tool places is chosen in its strip (bar/kinds/shape).
import type { FeatureDef } from '../../core/types'
import { ShapesLayer } from './ShapesLayer'

export const shapesFeature: FeatureDef = {
  tools: [{ id: 'shape', label: 'Shape', hotkey: '0' }],
  Layer: ShapesLayer,
}
