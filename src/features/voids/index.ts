// The voids feature's public face (v5). A stub from phase A: the voids builder fills in the
// Void mode of the floor tool, the void meshes, handles, railings and the selected void's card.
import type { FeatureDef } from '../../core/types'
import { VoidsLayer } from './VoidsLayer'

export const voidsFeature: FeatureDef = {
  // No tool of its own: voids are drawn by the floor tool in Void mode (useUI floorMode).
  tools: [],
  Layer: VoidsLayer,
}
