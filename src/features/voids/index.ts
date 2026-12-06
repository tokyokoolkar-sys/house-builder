// The voids feature's public face (v5): holes cut in an upper level's floor slab, and their railings.
import type { FeatureDef } from '../../core/types'
import { VoidOptions } from './VoidOptions'
import { VoidsLayer } from './VoidsLayer'

export const voidsFeature: FeatureDef = {
  // No tool of its own: voids are drawn by the floor tool in Void mode (useUI floorMode).
  tools: [],
  Layer: VoidsLayer,
  selectionOptions: { void: { label: 'Void', Options: VoidOptions } },
}
