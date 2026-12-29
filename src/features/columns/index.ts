// The columns feature's public face.
import type { FeatureDef } from '../../core/types'
import { ColumnsLayer } from './ColumnsLayer'

export const columnsFeature: FeatureDef = {
  tools: [{ id: 'column', label: 'Column', hotkey: '8' }],
  Layer: ColumnsLayer,
}
