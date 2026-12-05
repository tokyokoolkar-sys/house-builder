import { GROUND_LEVEL_ID } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { computeRooms, type Room } from './rooms'

/**
 * The doc with only the walls that stand on this level or rise into it from below (tall walls, v5):
 * otherwise rooms never close across levels.
 */
const onLevel = (doc: HouseDoc, levelId: Id): HouseDoc => ({
  ...doc,
  walls: Object.fromEntries(wallsOnLevel(doc, levelId).map((wall) => [wall.id, wall])),
})

/** Everything about a level's walls that its rooms depend on. */
const geometryKey = (doc: HouseDoc) =>
  Object.values(doc.walls)
    .map(({ id, a, b, bulge }) => `${id}:${a.x},${a.z},${b.x},${b.z},${bulge}`)
    .join(';')

const last = new Map<Id, { key: string; rooms: Room[] }>()

/** The rooms closed by one level's walls, handing back the same array until those walls' geometry changes. */
export function roomsFor(doc: HouseDoc, levelId: Id = GROUND_LEVEL_ID): Room[] {
  const level = onLevel(doc, levelId)
  const key = geometryKey(level)
  const cached = last.get(levelId)
  if (cached?.key === key) return cached.rooms
  const rooms = computeRooms(level)
  last.set(levelId, { key, rooms })
  return rooms
}

/** One level's rooms. Re-renders only when that level's wall geometry changes, not on every commit. */
export function useRooms(levelId: Id): Room[] {
  return useHouse((s) => roomsFor(s.doc, levelId))
}
