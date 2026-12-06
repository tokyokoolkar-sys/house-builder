import type { FeatureDef } from '../../core/types'
import { FloorOptions } from './FloorOptions'
import { FloorsLayer } from './FloorsLayer'
import { SelectedFloorOptions } from './SelectedFloorOptions'

export const floorsFeature: FeatureDef = {
  tools: [{ id: 'floor', label: 'Floor', hotkey: '5', Options: FloorOptions }],
  Layer: FloorsLayer,
  selectionOptions: { floor: { label: 'Floor', Options: SelectedFloorOptions } },
}
