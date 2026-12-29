// The one-commit edits of a selected room. A room has no record until its first edit: that edit
// pins one at the clicked point, with the other part left at the default.
import { FLOOR_FINISH_KINDS, WALL_FINISH_KINDS } from '../../core/constants'
import type { FinishPart } from '../../core/finishEdit'
import { levelIndex } from '../../core/levels'
import { useHouse } from '../../core/store'
import { listOf, type Ids } from '../../core/editEach'
import type { HouseDoc, Id, RoomSelection } from '../../core/types'
import { sameFinish } from '../catalog/catalogRules'
import { roomEdge } from '../finishes/roomFinishes'
import { roomsFor } from '../walls/useRooms'
import { DEFAULT_ROOM, roomAt } from './roomFinish'

export type RoomPartName = 'floor' | 'ceiling' | 'edge'

const TITLES: Record<RoomPartName, string> = { floor: 'Room floor', ceiling: 'Room ceiling', edge: 'Slab edge' }

/**
 * The room's floor or ceiling, or (v56, SPEC v56 rule 2) the edge of the slab it stands on, which while it has no paint of its own
 * reads as what shows there. Reads as undefined (so edits do nothing) once no room contains the point.
 */
export function roomPart(selection: RoomSelection, which: RoomPartName): FinishPart {
  const { id, levelId, at } = selection
  return {
    ...(which === 'edge' ? { unset: (doc) => !doc.rooms[id]?.edge, standInWhole: true } : {}),
    title: TITLES[which],
    family: which === 'floor' ? 'floor' : 'wall',
    kinds: which === 'floor' ? FLOOR_FINISH_KINDS : WALL_FINISH_KINDS,
    read: (doc) => {
      const room = roomAt(roomsFor(doc, levelId), at)
      if (!room) return undefined
      if (which === 'edge') return levelIndex(doc, levelId) > 0 ? roomEdge(doc, levelId, room).finish : undefined
      return (Object.hasOwn(doc.rooms, id) ? doc.rooms[id] : DEFAULT_ROOM)[which]
    },
    write: (draft, finish) => {
      if (!Object.hasOwn(draft.rooms, id)) {
        draft.rooms[id] = {
          id,
          levelId,
          at: { x: at.x, z: at.z },
          floor: structuredClone(DEFAULT_ROOM.floor),
          ceiling: structuredClone(DEFAULT_ROOM.ceiling),
        }
      }
      Object.assign(draft.rooms[id], { [which]: finish })
    },
  }
}

/** v57: whether it has more to put back than the edge of its slab. */
export function canResetRoom(doc: HouseDoc, id: Id): boolean {
  if (!Object.hasOwn(doc.rooms, id)) return false
  const { floor, ceiling, edge } = doc.rooms[id]
  return !(edge && sameFinish(floor, DEFAULT_ROOM.floor) && sameFinish(ceiling, DEFAULT_ROOM.ceiling))
}

/**
 * Back to oak and chalk: removes the rooms' finishes, in one commit. Nothing happens when they have none. v56: the edge of a slab is
 * the storey card's to reset, so a paint of its own stays.
 */
export function resetRooms(ids: Ids): boolean {
  const { doc, commit } = useHouse.getState()
  const own = listOf(ids).filter((id) => canResetRoom(doc, id))
  if (own.length === 0) return false
  commit('Reset room', (draft) => {
    for (const id of own) {
      if (draft.rooms[id].edge) Object.assign(draft.rooms[id], structuredClone(DEFAULT_ROOM))
      else delete draft.rooms[id]
    }
  })
  return true
}
