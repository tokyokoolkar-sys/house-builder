// The walls feature's public face. Other features import only from here.
import type { FeatureDef } from '../../core/types'
import { SelectedWallOptions, WallToolOptions } from './WallOptions'
import { WallsLayer } from './WallsLayer'

export { useWallCutHeight } from './cutStore'
export { computeRooms, type Room } from './rooms'
export { useRooms } from './useRooms'
export {
  alongStations,
  bendsWithWall,
  flatOpeningFits,
  openingPlacement,
  wallClosestAlong,
  wallDirection,
  wallLeftNormal,
  wallLeftNormalAt,
  wallLength,
  wallMidpoint,
  wallPointAt,
  wallPolyline,
  wallTangentAt,
  type WallHit,
} from './wallMath'
export { useWallPointer } from './wallPointer'
// Smooth curves (SPEC v11 Q15).
export { roofEdgeSmoothBends, smoothWall, snapBend, wallSmoothBends } from './smooth'
// Circular-arc math on any { a, b, bulge }, for roof edges that bend like walls.
export {
  arcOf,
  closestAlong as curveClosestAlong,
  arcLength as curveLength,
  pointAt as curvePointAt,
  polyline as curvePolyline,
  type Arc,
  type Curve,
} from './arc'

export const wallsFeature: FeatureDef = {
  tools: [
    { id: 'wall', label: 'Wall', hotkey: '2', Options: WallToolOptions },
    { id: 'room', label: 'Room', hotkey: '3' },
  ],
  Layer: WallsLayer,
  selectionOptions: { wall: { label: 'Wall', Options: SelectedWallOptions } },
}
