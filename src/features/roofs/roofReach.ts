// v57 (SPEC v57 rule 11): what one click of the roof tool takes, read off the pointer: with "Whole house" all the rooms that belong together
// there, with "One room" that room, and over a drawn floor no room holds that floor. Beside them all a click sets the first corner. Which it
// is, is asked every frame; what comes of it is worked out when that changes.
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { linkOutline } from '../follow/roomLink'
import { coveredShare, isCovered, roofsOn, roomsAbove, type RoomGroup } from '../follow/roomTargets'
import { floorOutline } from '../floors/floorOutline'
import type { Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'
import { floorRoofOutline, floorAt, roofOutlineOfRoom, roomAt, type NewRoofChoices } from './room'
import { roofForFloor, roofForRoom, roofGroups, roofsOver, type Linked } from './roomRoofs'

export type RoofReach = 'house' | 'room' | 'corners'
export const ROOF_REACHES = [
  { value: 'house', name: 'Whole house' },
  { value: 'room', name: 'One room' },
  { value: 'corners', name: 'By corners' },
] as const satisfies readonly { value: RoofReach; name: string }[]

export const UNDER_ROOMS = 'The storey above has rooms over all of this one'
/** of its area: walls a little out of line with those below leave a sliver, which is no place for a roof */
const ALL_OF_IT = 0.98

/** The rooms of the storey, and what of it has no roof yet: rooms, those that belong together, and drawn floors. */
export interface RoofPlaces {
  rooms: readonly Room[]
  open: ReadonlySet<Room>
  /** those with rooms of the storey above over all of them */
  under: ReadonlySet<Room>
  groups: readonly RoomGroup[]
  floors: readonly FloorShape[]
}

export function roofPlaces(doc: HouseDoc, levelId: Id): RoofPlaces {
  const rooms = roomsFor(doc, levelId)
  const roofs = roofsOn(doc, levelId)
  const above = roomsAbove(doc, levelId)
  return {
    rooms,
    open: new Set(rooms.filter((room) => !isCovered(room.polygon, roofs))),
    under: new Set(rooms.filter((room) => coveredShare(room.polygon, above) >= ALL_OF_IT)),
    groups: roofGroups(doc, levelId),
    floors: Object.values(doc.floors).filter((floor) => floor.levelId === levelId && !isCovered(floorOutline(floor), roofs)),
  }
}

/** A room inside another is left to that one's roof. */
const groupOf = (groups: readonly RoomGroup[], room: Room) =>
  groups.find(({ rooms }) => rooms.includes(room)) ?? groups.find(({ rooms }) => isCovered(room.polygon, rooms.map(({ polygon }) => polygon)))

/**
 * What a click there takes, by a name: the same one while the pointer stays on it. null: nothing, it sets a corner. `atTop` is the pointer on
 * the walls' tops, where a room is seen, and `onFloor` on the storey's floor, where a balcony is that has no walls.
 */
export function roofTakeAt({ rooms, open, groups, floors }: RoofPlaces, atTop: Vec2 | null, onFloor: Vec2 | null, reach: RoofReach): string | null {
  if (reach === 'corners') return null
  const room = (atTop && roomAt(atTop, rooms)) ?? (onFloor && roomAt(onFloor, rooms))
  if (room) {
    if (reach === 'room') return open.has(room) ? `room:${room.id}` : null
    const group = groupOf(groups, room)
    return group ? `house:${group.rooms[0].id}` : null
  }
  const floor = onFloor && floorAt(onFloor, floors)
  return floor ? `floor:${floor.id}` : null
}

export type RoofTake =
  /** these roofs, each following what it covers */
  | { made: Linked; label: string }
  | { outline: Room['outline']; refused: string }

export function roofTake(doc: HouseDoc, { rooms, open, under, groups, floors }: RoofPlaces, take: string, choices: NewRoofChoices): RoofTake | null {
  const [sort, id] = [take.slice(0, take.indexOf(':')), take.slice(take.indexOf(':') + 1)]
  const taken = (made: Linked | string, outline: Room['outline'], label: string): RoofTake => (typeof made === 'string' ? { outline, refused: made } : { made, label })
  if (sort === 'house') {
    const group = groups.find((one) => one.rooms[0].id === id)
    return group ? taken(roofsOver(doc, [group], choices), roofOutlineOfRoom(linkOutline(group.face.outline)), 'Roof house') : null
  }
  if (sort === 'room') {
    const room = rooms.find((one) => one.id === id && open.has(one))
    return room ? taken(under.has(room) ? UNDER_ROOMS : roofForRoom(doc, room, choices), roofOutlineOfRoom(room.outline), 'Roof room') : null
  }
  const floor = floors.find((one) => one.id === id)
  return floor ? taken(roofForFloor(doc, floor, choices), floorRoofOutline(floor), 'Roof floor') : null
}
