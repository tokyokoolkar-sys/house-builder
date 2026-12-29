// The door and window feature's public face. v57: no cards; the tool has the strip and what is selected its bar (features/bar).
import type { FeatureDef } from '../../core/types'
import { OpeningsLayer } from './OpeningsLayer'

export const openingsFeature: FeatureDef = {
  tools: [{ id: 'opening', label: 'Door & window', hotkey: '4' }],
  Layer: OpeningsLayer,
}
