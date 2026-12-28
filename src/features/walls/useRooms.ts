import { GROUND_LEVEL_ID } from '../../core/constants'
import { hangsOver, wallsOnLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Wall } from '../../core/types'
import { computeRooms, type Room } from './rooms'

/**
 * The walls that close this level's rooms: those that stand on it or rise into it from below (tall walls, v5), less
 * those that hang over it (v24, SPEC H5: the walker passes under them). Filtered here, not in wallsOnLevel: joining,
 * splitting, snapping and slabs still take every wall.
 */
export const roomWalls = (doc: HouseDoc, levelId: Id): Wall[] => wallsOnLevel(doc, levelId).filter((wall) => !hangsOver(doc, wall, levelId))

/** The doc with only roomWalls: otherwise rooms never close across levels. */
const onLevel = (doc: HouseDoc, levelId: Id): HouseDoc => ({
  ...doc,
  walls: Object.fromEntries(roomWalls(doc, levelId).map((wall) => [wall.id, wall])),
})

/** Everything about a level's walls that its rooms depend on. */
const geometryKey = (doc: HouseDoc) =>
  Object.values(doc.walls)
    .map(({ id, a, b, bulge }) => `${id}:${a.x},${a.z},${b.x},${b.z},${bulge}`)
    .join(';')

interface Kept {
  key: string
  rooms: Room[]
  /** v55: the lists of a published house they were found in. Not of the copy a change is being made in: that one is written to. */
  walls?: HouseDoc['walls']
  levels?: HouseDoc['levels']
}

const last = new Map<Id, Kept>()

/** The rooms closed by one level's walls, handing back the same array until those walls' geometry changes. */
export function roomsFor(doc: HouseDoc, levelId: Id = GROUND_LEVEL_ID): Room[] {
  const cached = last.get(levelId)
  // v55: a change of stairs or railings leaves both lists the objects they were (core/untouched), and this is asked dozens of times
  // for every change.
  if (cached && cached.walls === doc.walls && cached.levels === doc.levels) return cached.rooms
  const level = onLevel(doc, levelId)
  const key = geometryKey(level)
  const rooms = cached?.key === key ? cached.rooms : computeRooms(level)
  last.set(levelId, { key, rooms, ...(useHouse.getState().doc === doc ? { walls: doc.walls, levels: doc.levels } : {}) })
  return rooms
}

/** One level's rooms. Re-renders only when that level's wall geometry changes, not on every commit. */
export function useRooms(levelId: Id): Room[] {
  return useHouse((s) => roomsFor(s.doc, levelId))
}
