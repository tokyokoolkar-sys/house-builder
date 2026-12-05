// The stairs feature's public face. Phase A stub: the tool has its slot (9) and does nothing yet;
// the stairs builder fills this folder (tool, layer, handles, card).
import type { FeatureDef } from '../../core/types'

function StairsLayer() {
  return null
}

export const stairsFeature: FeatureDef = {
  tools: [{ id: 'stair', label: 'Stair', hotkey: '9' }],
  Layer: StairsLayer,
}
