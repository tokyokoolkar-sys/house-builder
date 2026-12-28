// The railings feature's public face (SPEC v15 rule 6). The tool has no number: its key is N. v55: no cards; the tool has the
// strip and a selected railing its bar (features/bar).
import type { FeatureDef } from '../../core/types'
import { RailingLayer } from './RailingLayer'

export const railingsFeature: FeatureDef = {
  tools: [{ id: 'railing', label: 'Railing', hotkey: 'N' }],
  Layer: RailingLayer,
}
