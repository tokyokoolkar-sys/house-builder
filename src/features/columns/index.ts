// The columns feature's public face.
import type { FeatureDef } from '../../core/types'
import { ColumnOptions, SelectedColumnOptions } from './ColumnOptions'
import { ColumnsLayer } from './ColumnsLayer'

export const columnsFeature: FeatureDef = {
  tools: [{ id: 'column', label: 'Column', hotkey: '8', Options: ColumnOptions }],
  Layer: ColumnsLayer,
  selectionOptions: { column: { label: 'Column', Options: SelectedColumnOptions } },
}
