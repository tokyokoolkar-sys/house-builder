// The walls feature's public face. Other features import only from here.
import type { FeatureDef } from '../../core/types'
import { WallsLayer } from './WallsLayer'

export { useWallCutHeight } from './cutStore'
export { computeRooms, type Room } from './rooms'
export { useRooms } from './useRooms'
export {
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

export const wallsFeature: FeatureDef = {
  tools: [
    { id: 'wall', label: 'Wall', hotkey: '2' },
    { id: 'room', label: 'Room', hotkey: '3' },
  ],
  Layer: WallsLayer,
}
