// The rooms feature: a selected room's outline and its card. Rooms themselves are derived by the walls.
import type { FeatureDef } from '../../core/types'
import { RoomOptions } from './RoomOptions'
import { RoomsLayer } from './RoomsLayer'

export const roomsFeature: FeatureDef = {
  // No tool: a room is selected by clicking its floor under the select tool.
  tools: [],
  Layer: RoomsLayer,
  selectionOptions: { room: { label: 'Room', Options: RoomOptions } },
}
