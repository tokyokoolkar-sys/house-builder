// The reference image feature (SPEC v22 22c): a picture under the active level, in Plan. No tool: its button is in the action cluster.
import type { FeatureDef } from '../../core/types'
import { RefImageLayers } from './RefImageLayer'

export const refImageFeature: FeatureDef = {
  tools: [],
  Layer: RefImageLayers,
}
