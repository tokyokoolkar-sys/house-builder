// The voids feature's public face (v5): holes cut in an upper level's floor slab, and their railings. v55: no card, a bar (features/bar).
import type { FeatureDef } from '../../core/types'
import { VoidsLayer } from './VoidsLayer'

export const voidsFeature: FeatureDef = {
  // No tool of its own: voids are drawn by the floor tool in Void mode (useUI floorMode).
  tools: [],
  Layer: VoidsLayer,
}
