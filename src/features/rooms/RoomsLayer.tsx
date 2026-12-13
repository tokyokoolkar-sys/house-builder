// A selected room's outline, on its level's floor, in the handle white like a selected floor's (SPEC v9 Q3).
import { Line } from '../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { FLOOR_Y, HANDLE_COLOR } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { roomsFor } from '../walls/useRooms'
import { insetRing, outlineInset } from './outline'
import { roomAt } from './roomFinish'

/** the outline floats this far over the room's floor, above the nested floors */
const OUTLINE_LIFT = 0.035
/** A pale band under the pop line, so it reads on oak and terracotta floors as well as on pale ones. */
const HALO_COLOR = '#fbf8f2'
const HALO_DROP = 0.004
const noRaycast = () => null

function RoomOutline({ selection }: { selection: RoomSelection }) {
  const { levelId, at } = selection
  const room = useHouse((s) => roomAt(roomsFor(s.doc, levelId), at))
  const walls = useHouse((s) => s.doc.walls)
  const { base, relation } = useLevelPlace(levelId)
  const points = useMemo(
    () => {
      if (!room) return null
      const ring = insetRing(room.polygon, outlineInset(room.wallIds.flatMap((id) => (walls[id] ? [walls[id]] : []))))
      return [...ring, ring[0]].map(({ x, z }) => [x, FLOOR_Y + OUTLINE_LIFT, z] as [number, number, number])
    },
    [room, walls],
  )
  // Walls that moved or an undo can leave nothing around the point: the card goes with the outline.
  useEffect(() => {
    if (!room) useUI.getState().setSelection(null)
  }, [room])
  if (!points || relation !== 'active') return null
  return (
    <group position-y={base}>
      <group position-y={-HALO_DROP}>
        <Line points={points} color={HALO_COLOR} lineWidth={7} raycast={noRaycast} />
      </group>
      <Line points={points} color={HANDLE_COLOR} lineWidth={3} raycast={noRaycast} />
    </group>
  )
}

export function RoomsLayer() {
  const selection = useUI((s): RoomSelection | null => (s.tool === 'select' && s.selection?.kind === 'room' ? s.selection : null))
  return selection ? <RoomOutline selection={selection} /> : null
}
