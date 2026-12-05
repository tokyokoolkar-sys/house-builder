// Steel columns. Phase A registers the feature so tool 8 and the doc's columns exist; the columns builder fills it in.
import type { FeatureDef } from '../../core/types'

export const columnsFeature: FeatureDef = {
  tools: [{ id: 'column', label: 'Column', hotkey: '8' }],
  Layer: () => null,
}
