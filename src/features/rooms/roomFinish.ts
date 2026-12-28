// Room finishes: which RoomFinish applies to an automatic room, and selecting a room by a point.
// Rooms are derived from the walls, so a finish is pinned by a point and found again by it.
import { DEFAULT_FINISH } from '../../core/finishes'
import { pointInPolygon, signedArea } from '../../core/geometry'
import type { HouseDoc, Id, RoomFinish, RoomSelection, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { isPublished } from '../../core/untouched'
import { roomsFor } from '../walls/useRooms'
import type { Room } from '../walls/rooms'

const area = (room: Room) => Math.abs(signedArea(room.polygon))

/** The smallest of these rooms that contains the point (the inner one, when rooms nest). */
export function roomAt(rooms: readonly Room[], at: Vec2): Room | undefined {
  let best: Room | undefined
  for (const room of rooms) {
    if (pointInPolygon(at, room.polygon) && (!best || area(room) < area(best))) best = room
  }
  return best
}

/**
 * The finish that applies to this room of the level: the first RoomFinish (in doc order) whose point
 * lies in it, and in no smaller room of the level. None when no finish is pinned there.
 */
export function roomFinishFor(doc: HouseDoc, levelId: Id, room: Room): RoomFinish | undefined {
  if (!isPublished(doc)) return pinnedIn(doc, levelId).get(room.id)
  let levels = pinned.get(doc)
  if (!levels) pinned.set(doc, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) levels.set(levelId, (found = pinnedIn(doc, levelId)))
  return found.get(room.id)
}

/** v56: the finishes of a published house by the room they lie in, found once: every room's slab, floor and pick asks. */
const pinned = new WeakMap<HouseDoc, Map<Id, Map<string, RoomFinish>>>()

function pinnedIn(doc: HouseDoc, levelId: Id): Map<string, RoomFinish> {
  const rooms = roomsFor(doc, levelId)
  const found = new Map<string, RoomFinish>()
  for (const finish of Object.values(doc.rooms)) {
    const room = finish.levelId === levelId ? roomAt(rooms, finish.at) : undefined
    if (room && !found.has(room.id)) found.set(room.id, finish)
  }
  return found
}

/** What a room shows when no finish is pinned in it: oak floor, chalk ceiling. */
export const DEFAULT_ROOM = { floor: DEFAULT_FINISH.floor(), ceiling: DEFAULT_FINISH.wall() }

/**
 * The selection for the room of this level under the point: the finish pinned in it, or a fresh id for
 * the first edit to create one at the point. Undefined when no room of the level contains the point.
 */
export function roomSelectionAt(doc: HouseDoc, levelId: Id, at: Vec2): RoomSelection | undefined {
  const room = roomAt(roomsFor(doc, levelId), at)
  if (!room) return undefined
  const pinned = roomFinishFor(doc, levelId, room)
  return pinned
    ? { kind: 'room', id: pinned.id, levelId, at: { ...pinned.at } }
    : { kind: 'room', id: crypto.randomUUID(), levelId, at: { x: at.x, z: at.z } }
}

/** Selects the room under the point, or clears the selection when there is none. */
export function selectRoomAt(doc: HouseDoc, levelId: Id, at: Vec2): void {
  useUI.getState().setSelection(roomSelectionAt(doc, levelId, at) ?? null)
}
