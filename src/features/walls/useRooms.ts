import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { computeRooms, type Room } from './rooms'

/** Everything about the walls that rooms depend on. */
const geometryKey = (doc: HouseDoc) =>
  Object.values(doc.walls)
    .map(({ id, a, b, bulge }) => `${id}:${a.x},${a.z},${b.x},${b.z},${bulge}`)
    .join(';')

let last: { key: string; rooms: Room[] } | null = null

/** computeRooms, handing back the same array until the wall geometry changes. */
export function roomsFor(doc: HouseDoc): Room[] {
  const key = geometryKey(doc)
  if (last?.key !== key) last = { key, rooms: computeRooms(doc) }
  return last.rooms
}

/** Re-renders only when the wall geometry changes, not on every commit. */
export function useRooms(): Room[] {
  return useHouse((s) => roomsFor(s.doc))
}
