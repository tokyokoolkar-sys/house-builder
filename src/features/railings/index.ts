// The railings feature's public face (SPEC v15 rule 6). The tool has no number: its key is N.
import type { FeatureDef } from '../../core/types'
import { RailingLayer } from './RailingLayer'
import { RailingOptions, SelectedRailingOptions } from './RailingOptions'

export const railingsFeature: FeatureDef = {
  tools: [{ id: 'railing', label: 'Railing', hotkey: 'N', Options: RailingOptions }],
  Layer: RailingLayer,
  selectionOptions: { railing: { label: 'Railing', Options: SelectedRailingOptions } },
}
