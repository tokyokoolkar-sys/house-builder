// The door and window feature's public face.
import type { FeatureDef } from '../../core/types'
import { OpeningOptions, SelectedOpeningOptions } from './OpeningOptions'
import { OpeningsLayer } from './OpeningsLayer'

export const openingsFeature: FeatureDef = {
  tools: [{ id: 'opening', label: 'Door & window', hotkey: '4', Options: OpeningOptions }],
  Layer: OpeningsLayer,
  selectionOptions: { opening: { label: 'Opening', Options: SelectedOpeningOptions } },
}
