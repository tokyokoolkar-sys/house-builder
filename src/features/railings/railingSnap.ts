// v15 rules 6 and 9: where a railing point lands. An object catch first (wall ends, midpoints, faces, guides; the
// walls profile, with Ctrl turning it off), then the corners and edges of the level's floors and flat roofs, else the
// point as given. Pure enough to test: it reads the store and the snap settings, and nothing else.
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { snapPlanPoint } from '../snapping'
import { snapRailingPoint } from './railingPlace'

export interface RailingSnapRequest {
  /** the height of the plane the point is on, for the marker */
  y: number
  /** the snap reach in metres at the point */
  radius: number
  ctrlKey?: boolean
  /** a railing being dragged: its own nodes are not targets */
  exclude?: ReadonlySet<Id>
}

export function railingSnap(point: Vec2, levelId: Id, request: RailingSnapRequest): Vec2 {
  // The identity grid: with no object catch the point comes back as it was, and the outline snap below decides.
  const caught = snapPlanPoint({ ...request, point, levelId, profile: 'walls', grid: (p) => p })
  if (caught.x !== point.x || caught.z !== point.z) return caught
  return snapRailingPoint(point, useHouse.getState().doc, levelId)
}
