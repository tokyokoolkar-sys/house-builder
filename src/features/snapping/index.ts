// The snapping feature's public face (SPEC v11).
import type { FeatureDef } from '../../core/types'
import { SnapMarker } from './SnapMarker'

export {
  metresPerPixel,
  pickSnap,
  resolveSnap,
  SNAP_PIXELS,
  snapTargets,
  type SnapHit,
  type SnapMark,
  type SnapProfile,
  type SnapTarget,
} from './objectSnap'
export { clearSnapMark, snapPlanPoint, type PlanSnapRequest } from './snapPoint'
export { wallCorners, type FaceCorner } from './wallCorners'
export { objectSnapAllowed, useSnapMark } from './markStore'
export { eventSnapRadius, useClosingReach, useSnapRadius } from './useSnapRadius'

/** No tool of its own: its layer is the marker every snapping tool shows through useSnapMark. */
export const snappingFeature: FeatureDef = { tools: [], Layer: SnapMarker }
