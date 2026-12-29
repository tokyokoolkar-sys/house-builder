// The repeat feature's public face (SPEC v12 rules 1–5): the copies drawn instanced, and the pull arrow. Its bar is bar/kinds/repeat.
import type { FeatureDef } from '../../core/types'
import { RepeatLayer } from './RepeatLayer'

export const repeatFeature: FeatureDef = {
  tools: [],
  Layer: RepeatLayer,
}
