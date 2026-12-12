// The bulldozer's rule (SPEC v6 Q16): when there is nothing to clear. The action itself is `clearLot` in the store.
import { GROUND_LEVEL_ID, WALL_HEIGHT } from './constants'
import type { HouseDoc } from './types'

/** Nothing built: no walls, openings, floors, roofs, columns, railings, stairs, voids, rooms, shapes or furniture, and only the ground at its default height. */
export function isLotEmpty(doc: HouseDoc): boolean {
  const [ground] = doc.levels
  return (
    doc.levels.length === 1 &&
    ground.id === GROUND_LEVEL_ID &&
    ground.height === WALL_HEIGHT &&
    [doc.walls, doc.openings, doc.floors, doc.roofs, doc.columns, doc.railings, doc.stairs, doc.voids, doc.rooms, doc.shapes, doc.furniture].every(
      (items) => Object.keys(items).length === 0,
    )
  )
}
