// The roofs feature's public face.
import type { FeatureDef } from '../../core/types'
import { RoofOptions } from './RoofOptions'
import { RoofsLayer } from './RoofsLayer'
import { SelectedRoofOptions } from './SelectedRoofOptions'

export const roofsFeature: FeatureDef = {
  tools: [{ id: 'roof', label: 'Roof', hotkey: '6', Options: RoofOptions }],
  Layer: RoofsLayer,
  selectionOptions: { roof: { label: 'Roof', Options: SelectedRoofOptions } },
}
