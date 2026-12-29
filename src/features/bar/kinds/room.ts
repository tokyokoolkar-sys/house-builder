// v57 (SPEC v57 rules 6, 19 and 38): a room in the bar, by its name and its colours: its walls make it, so there is nothing to turn, repeat or
// duplicate. Room has one picture and so no strip, only a line while the lot is empty.
import { isLotEmpty } from '../../../core/bulldoze'
import { useLastPointer } from '../../../core/pointer'
import { useHouse } from '../../../core/store'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import { hasLevelAbove, levelBase } from '../../../core/levels'
import type { HouseDoc, Id, RoomSelection } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { canResetRoom, resetRoom, roomPart } from '../../rooms/roomEdit'
import { roomAt } from '../../rooms/roomFinish'
import { roomsFor } from '../../walls/useRooms'
import { RoomName } from '../RoomName'
import type { Colour, KindFile } from './record'

const NO_BUTTONS = [] as const
const TURN = [TURN_BUTTON] as const

/** The house has no record of a room until something is set on it: where it is the selection says. */
function placeOf(id: Id): RoomSelection | null {
  const { selection } = useUI.getState()
  return selection?.kind === 'room' && selection.id === id ? selection : null
}

function colours(doc: HouseDoc, id: Id): Colour[] {
  const at = placeOf(id)
  if (!at) return []
  const floor: Colour = { menu: 'room-floor', label: 'Floor', part: roomPart(at, 'floor') }
  return hasLevelAbove(doc, at.levelId) ? [floor, { menu: 'room-ceiling', label: 'Ceiling', part: roomPart(at, 'ceiling') }] : [floor]
}

export const room: KindFile = {
  thing: {
    kind: 'room',
    nouns: () => ({ one: 'room', many: 'rooms' }),
    colours,
    Also: RoomName,
    deletes: {
      says: 'Put its colours back',
      any: canResetRoom,
      run(id) {
        const at = placeOf(id)
        if (at) resetRoom(at)
      },
    },
    // It is no mesh of its own.
    outline(doc, id) {
      const at = placeOf(id)
      const found = at && roomAt(roomsFor(doc, at.levelId), at.at)
      return found ? found.polygon.map(({ x, z }) => ({ x, y: levelBase(doc, at.levelId), z })) : []
    },
  },
  parts: [
    {
      id: 'room',
      places: ['wall', 'room'],
      useLine: () => (useHouse((s) => isLotEmpty(s.doc)) ? 'Drag on the grass to make your first room' : null),
      useKeys: () => (useLastPointer((s) => s.kind === 'touch') ? TURN : NO_BUTTONS),
    },
  ],
}
