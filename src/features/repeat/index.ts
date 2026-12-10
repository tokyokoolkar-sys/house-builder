// The repeat feature's public face (SPEC v12 rules 1–5): the copies drawn instanced, the pull arrow, the repeat's card.
import type { FeatureDef } from '../../core/types'
import { RepeatLayer } from './RepeatLayer'
import { RepeatOptions } from './RepeatOptions'

export const repeatFeature: FeatureDef = {
  tools: [],
  Layer: RepeatLayer,
  selectionOptions: { repeat: { label: 'Repeat', Options: RepeatOptions } },
}
