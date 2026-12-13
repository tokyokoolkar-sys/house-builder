// The rooms feature: a selected room's outline and its card. Rooms themselves are derived by the walls.
// v22: and, in Plan, each room's name and area, and the Dimensions switch's chains.
import type { FeatureDef } from '../../core/types'
import { RoomOptions } from './RoomOptions'
import { RoomsLayers } from './RoomsLayers'

export const roomsFeature: FeatureDef = {
  // No tool: a room is selected by clicking its floor under the select tool.
  tools: [],
  Layer: RoomsLayers,
  selectionOptions: { room: { label: 'Room', Options: RoomOptions } },
}
