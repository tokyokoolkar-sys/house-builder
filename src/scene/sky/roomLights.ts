// v51 (SPEC v51 rule 8): at night a room with something over it and no lamp of its own has a soft warm light, so a house
// without lamps is not dark. Pure: LightPool shares its lights between these and the lamps. Nothing is in the house.
import { pointInPolygon, signedArea } from '../../core/geometry'
import { levelBase, levelIndex, levelRelation, levelTop } from '../../core/levels'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { floorOutline } from '../../features/floors/floorOutline'
import { COVERED_SHARE, coveredShare, openAt, roofsOn } from '../../features/follow/roomTargets'
import { lightPoint } from '../../features/rooms/roomLabels'
import { sampleOutline } from '../../features/roofs/outline'
import type { Room } from '../../features/walls/rooms'
import { roomsFor } from '../../features/walls/useRooms'
import type { Fixture } from './lightAssign'

/** the light hangs this far under the walls' tops, and no higher than this over the floor */
const UNDER = 0.4
const HIGHEST = 2.4
/** candela for the smallest room, and for each square metre more */
const FROM = 3.5
const PER_M2 = 0.2
const MOST = 9
/** no room is too small for its light to reach its walls */
const SHORTEST = 2.5

/** Whether something is over at least half of the room: a roof of its own level or a higher one, or a higher level's floor. */
export function hasCover(doc: HouseDoc, room: Room, level: Id): boolean {
  const from = levelIndex(doc, level)
  const above = doc.levels.slice(from + 1)
  if (coveredShare(room.polygon, [level, ...above.map((l) => l.id)].flatMap((id) => roofsOn(doc, id))) >= COVERED_SHARE) return true
  return above.some(({ id }) => {
    // A split level that starts lower stands beside this room or in it, not over it.
    if (levelBase(doc, id) < levelTop(doc, level) - 1e-9) return false
    const floors = Object.values(doc.floors).filter((floor) => floor.levelId === id)
    const slabs = [...roomsFor(doc, id).map((other) => other.polygon), ...floors.map((floor) => floorOutline(floor))]
    return coveredShare(room.polygon, slabs) - coveredShare(room.polygon, openAt(doc, id)) >= COVERED_SHARE
  })
}

/** How far the roof over this point starts under the walls' tops ("Above walls" below 0), or 0. */
const lowered = (doc: HouseDoc, level: Id, at: Vec2): number =>
  Math.min(0, ...Object.values(doc.roofs).filter((roof) => roof.levelId === level && roof.baseOffset < 0 && pointInPolygon(at, sampleOutline(roof.nodes, roof.bulges))).map((roof) => roof.baseOffset))

export const size = (room: Room) => Math.abs(signedArea(room.polygon))
/** The smallest room the point is in: a room may lie inside another. */
export const roomOf = (at: Vec2, rooms: readonly Room[]): Room | undefined =>
  rooms.filter((room) => pointInPolygon(at, room.polygon)).sort((a, b) => size(a) - size(b))[0]

/**
 * The rooms this lamp lights, `rooms` being each level's: the one it stands in, and where it hangs in an opening over a
 * tall room, open by half or more to the level above, that room too.
 */
function litBy(doc: HouseDoc, lamp: Fixture, rooms: readonly (readonly Room[])[]): (Room | undefined)[] {
  let level = levelIndex(doc, lamp.levelId)
  const lit = [roomOf(lamp.position, rooms[level])]
  for (; level > 0; level--) {
    const holes = openAt(doc, doc.levels[level].id)
    const under = roomOf(lamp.position, rooms[level - 1])
    if (!under || !holes.some((hole) => pointInPolygon(lamp.position, hole)) || coveredShare(under.polygon, holes) < COVERED_SHARE) break
    lit.push(under)
  }
  return lit
}

/** The lights of the rooms shown that have no lamp among `lamps`, at full strength. */
export function roomLights(view: HouseDoc, activeLevelId: Id, lamps: readonly Fixture[]): Fixture[] {
  const out: Fixture[] = []
  const roomsOn = view.levels.map((level) => roomsFor(view, level.id))
  const taken = new Set(lamps.flatMap((lamp) => litBy(view, lamp, roomsOn)))
  for (const [i, level] of view.levels.entries()) {
    if (levelRelation(view, level.id, activeLevelId) === 'above') continue
    const rooms = roomsOn[i]
    const base = levelBase(view, level.id)
    for (const room of rooms) {
      if (taken.has(room) || !hasCover(view, room, level.id)) continue
      // The top of a tall room, open to the one below, which has the light of both.
      if (coveredShare(room.polygon, openAt(view, level.id)) >= COVERED_SHARE) continue
      const at = lightPoint(room, rooms)
      const y = base + Math.min(HIGHEST, level.height + lowered(view, level.id, at) - UNDER)
      const far = Math.max(...room.polygon.map((p) => Math.hypot(p.x - at.x, p.z - at.z)))
      out.push({
        id: `room:${level.id}:${room.id}`,
        levelId: level.id,
        position: { x: at.x, y, z: at.z },
        candela: Math.min(MOST, FROM + PER_M2 * size(room)),
        reach: Math.max(SHORTEST, Math.hypot(far, y - base)),
      })
    }
  }
  return out
}
