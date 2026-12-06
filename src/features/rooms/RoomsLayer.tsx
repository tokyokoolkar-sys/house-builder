// A selected room's outline, on its level's floor, in the pop colour like a selected floor's.
import { Line } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import { COLOR_POP, FLOOR_Y } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { roomsFor } from '../walls/useRooms'
import { roomAt } from './roomFinish'

/** the outline floats this far over the room's floor, above the nested floors */
const OUTLINE_LIFT = 0.035
const noRaycast = () => null

function RoomOutline({ selection }: { selection: RoomSelection }) {
  const { levelId, at } = selection
  const room = useHouse((s) => roomAt(roomsFor(s.doc, levelId), at))
  const { base, relation } = useLevelPlace(levelId)
  const points = useMemo(
    () => (room ? [...room.polygon, room.polygon[0]].map(({ x, z }) => [x, FLOOR_Y + OUTLINE_LIFT, z] as [number, number, number]) : null),
    [room],
  )
  // Walls that moved or an undo can leave nothing around the point: the card goes with the outline.
  useEffect(() => {
    if (!room) useUI.getState().setSelection(null)
  }, [room])
  if (!points || relation !== 'active') return null
  return (
    <group position-y={base}>
      <Line points={points} color={COLOR_POP} lineWidth={3} raycast={noRaycast} />
    </group>
  )
}

export function RoomsLayer() {
  const selection = useUI((s): RoomSelection | null => (s.tool === 'select' && s.selection?.kind === 'room' ? s.selection : null))
  return selection ? <RoomOutline selection={selection} /> : null
}
