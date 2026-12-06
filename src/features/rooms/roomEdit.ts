// The one-commit edits of a selected room. A room has no record until its first edit: that edit
// pins one at the clicked point, with the other part left at the default.
import { FLOOR_FINISH_KINDS, WALL_FINISH_KINDS } from '../../core/constants'
import type { FinishPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { roomsFor } from '../walls/useRooms'
import { DEFAULT_ROOM, roomAt } from './roomFinish'

export type RoomPartName = 'floor' | 'ceiling'

/** The room's floor or ceiling. Reads as undefined (so edits do nothing) once no room contains the point. */
export function roomPart(selection: RoomSelection, which: RoomPartName): FinishPart {
  const { id, levelId, at } = selection
  return {
    title: which === 'floor' ? 'Room floor' : 'Room ceiling',
    family: which === 'floor' ? 'floor' : 'wall',
    kinds: which === 'floor' ? FLOOR_FINISH_KINDS : WALL_FINISH_KINDS,
    read: (doc) => {
      if (!roomAt(roomsFor(doc, levelId), at)) return undefined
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

/** Back to oak and chalk: removes the room's finish. Nothing happens when it has none. */
export function resetRoom(selection: RoomSelection): boolean {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.rooms, selection.id)) return false
  commit('Reset room', (draft) => void delete draft.rooms[selection.id])
  return true
}
