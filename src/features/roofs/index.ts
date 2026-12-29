// The roofs feature's public face.
import type { FeatureDef } from '../../core/types'
import { RoofsLayer } from './RoofsLayer'

export const roofsFeature: FeatureDef = {
  tools: [{ id: 'roof', label: 'Roof', hotkey: '6' }],
  Layer: RoofsLayer,
}
