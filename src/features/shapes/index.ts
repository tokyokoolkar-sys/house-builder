// The shapes feature's public face (SPEC v10).
import type { FeatureDef } from '../../core/types'
import { SelectedShapeOptions, ShapeOptions } from './ShapeOptions'
import { ShapesLayer } from './ShapesLayer'

export const shapesFeature: FeatureDef = {
  tools: [{ id: 'shape', label: 'Shape', hotkey: '0', Options: ShapeOptions }],
  Layer: ShapesLayer,
  selectionOptions: { shape: { label: 'Shape', Options: SelectedShapeOptions } },
}
