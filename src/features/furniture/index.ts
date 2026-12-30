// v18: the furniture feature's public face (SPEC v18 rule 4). The tool has no number: its key is F.
import type { FeatureDef } from '../../core/types'
import { FurnitureLayer } from './FurnitureLayer'

export const furnitureFeature: FeatureDef = {
  tools: [{ id: 'furniture', label: 'Furniture', hotkey: 'F' }],
  Layer: FurnitureLayer,
}
