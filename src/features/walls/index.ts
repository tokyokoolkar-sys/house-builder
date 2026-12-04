// Stub: the walls builder replaces the bodies and keeps these exported names.
import { WALL_HEIGHT } from '../../core/constants'
import type { FeatureDef, HouseDoc, Id, Vec2 } from '../../core/types'

export interface Room {
  /** stable: the sorted wall ids, joined */
  id: string
  polygon: Vec2[]
  wallIds: Id[]
}

export function computeRooms(doc: HouseDoc): Room[] {
  void doc
  return []
}

/** How tall the wall is drawn right now: WALL_HEIGHT, or lower under the cutaway. */
export function useWallCutHeight(wallId: Id): number {
  void wallId
  return WALL_HEIGHT
}

export const wallsFeature: FeatureDef = {
  tools: [
    { id: 'wall', label: 'Wall', hotkey: '2' },
    { id: 'room', label: 'Room', hotkey: '3' },
  ],
  Layer: () => null,
}
