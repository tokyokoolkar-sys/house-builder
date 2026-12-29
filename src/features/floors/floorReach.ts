// v57 (SPEC v57 rule 11): what one click of the floor tool takes, read off the pointer: the floor of the room it is in, or a floor over the room
// below that has none here; with "Whole storey" every one of those. Beside them all a click sets the first corner. Which it is, is asked every
// frame; what comes of it is worked out when that changes.
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, HouseDoc, Id, Vec2 } from '../../core/types'
import { sameFinish } from '../catalog/catalogRules'
import { interiorPoints, roomLook } from '../finishes/roomFinishes'
import { isCovered, levelAboveOver } from '../follow/roomTargets'
import { roomPart } from '../rooms/roomEdit'
import { roomAt, roomFinishFor } from '../rooms/roomFinish'
import type { Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'
import { isRoomFinish } from './floorSettings'
import { commitFloorLinks, floorForRoom, levelUnder, wholeLevelFloors, type FloorLinks, type NewFloorChoices } from './roomFloors'

export type FloorReach = 'room' | 'storey' | 'corners'
export const FLOOR_REACHES = [
  { value: 'room', name: 'One room' },
  { value: 'storey', name: 'Whole storey' },
  { value: 'corners', name: 'By corners' },
] as const satisfies readonly { value: FloorReach; name: string }[]

export const GLASS_ROOM = "A room's own floor cannot be glass: draw one over it By corners"

/** The rooms of the storey, and those of the one below that have no floor over them here. */
export interface FloorPlaces {
  rooms: readonly Room[]
  below: readonly Room[]
}

export function floorPlaces(doc: HouseDoc, levelId: Id): FloorPlaces {
  const under = levelUnder(doc, levelId)
  if (typeof under === 'string') return { rooms: roomsFor(doc, levelId), below: [] }
  const covers = levelAboveOver(doc, under.id)
  return { rooms: roomsFor(doc, levelId), below: roomsFor(doc, under.id).filter((room) => !isCovered(room.polygon, covers)) }
}

/** What a click there takes, by a name: the same one while the pointer stays on it. null: nothing, it sets a corner. */
export function floorTakeAt({ rooms, below }: FloorPlaces, point: Vec2, reach: FloorReach): string | null {
  if (reach === 'corners') return null
  const own = roomAt(rooms, point)
  if (own) return reach === 'room' ? `room:${own.id}` : 'rooms'
  const under = roomAt(below, point)
  return under ? (reach === 'room' ? `below:${under.id}` : 'belows') : null
}

export type FloorTake =
  /** the floors of these rooms get the finish; none of them: they have it */
  | { rooms: readonly Room[]; label: string }
  /** these floors, each following its room */
  | { made: FloorLinks; label: string }
  | { rooms: readonly Room[]; refused: string }

export function floorTake(doc: HouseDoc, levelId: Id, { rooms, below }: FloorPlaces, take: string, choices: NewFloorChoices): FloorTake | null {
  const [sort, id] = [take.split(':')[0], take.slice(take.indexOf(':') + 1)]
  if (sort === 'belows') {
    const made = wholeLevelFloors(doc, levelId, choices)
    return typeof made === 'string' ? { rooms: below, refused: made } : { made, label: 'Floor whole storey' }
  }
  if (sort === 'below') {
    const room = below.find((one) => one.id === id)
    const made = room && floorForRoom(doc, levelId, room, choices)
    if (!made) return null
    return typeof made === 'string' ? { rooms: [room], refused: made } : { made, label: 'Floor over room' }
  }
  const asked = sort === 'rooms' ? rooms : rooms.filter((one) => one.id === id)
  if (!isRoomFinish(choices.material)) return { rooms: asked, refused: GLASS_ROOM }
  const finish = DEFAULT_FINISH.floor(choices.material)
  return { rooms: asked.filter((room) => !sameFinish(roomLook(doc, levelId, room).floor, finish)), label: sort === 'rooms' ? 'Floor whole storey' : 'Room floor' }
}

/** All of it in one step to undo, in the finish's own colour. */
export function finishRooms(levelId: Id, rooms: readonly Room[], kind: FloorFinishKind, label: string): void {
  const { doc, commit } = useHouse.getState()
  if (rooms.length === 0) return
  const all = roomsFor(doc, levelId)
  const parts = rooms.map((room) => {
    const pinned = roomFinishFor(doc, levelId, room)
    // In a room round another, a point of its own.
    const at = pinned?.at ?? interiorPoints(room.polygon).find((point) => roomAt(all, point) === room) ?? interiorPoints(room.polygon)[0]
    return roomPart({ kind: 'room', id: pinned?.id ?? crypto.randomUUID(), levelId, at }, 'floor')
  })
  commit(label, (draft) => {
    for (const part of parts) part.write(draft, DEFAULT_FINISH.floor(kind))
  })
}

export function layTake(levelId: Id, take: FloorTake, kind: FloorFinishKind): string | null {
  if ('refused' in take) return take.refused
  if ('made' in take) commitFloorLinks(take.label, take.made)
  else finishRooms(levelId, take.rooms, kind, take.label)
  return null
}
