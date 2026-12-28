// The level card's slab-edge part. While unset, each room's piece may wear a different ceiling, so the
// card stands on the first room's: what a first colour pick keeps the kind of.
import { storeySlabEdgePart, type FinishPart } from '../../core/finishEdit'
import type { Id } from '../../core/types'
import { slabEdgeFinish } from '../finishes/roomFinishes'
import { DEFAULT_ROOM } from '../rooms/roomFinish'
import { roomsFor } from '../walls/useRooms'

export const levelSlabEdgePart = (levelId: Id): FinishPart =>
  storeySlabEdgePart(levelId, (doc) => {
    const room = roomsFor(doc, levelId)[0]
    return room ? slabEdgeFinish(doc, levelId, room.polygon) : DEFAULT_ROOM.ceiling
  })
