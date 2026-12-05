// Oak floors for every room the walls enclose. Derived, never stored, never picked.
import { useMemo } from 'react'
import { AUTO_FLOOR_Y, FLOOR_Y, GROUND_LEVEL_ID } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { useRooms } from '../walls'
import { useFloorGeometry } from './floorGeometry'
import { floorMaterial } from './materials'

/**
 * A room inside a room is not a hole in the outer one (v1 has no holes), so
 * both floors cover the inner area. Smaller rooms sit a hair higher, so the
 * inner floor wins instead of flickering, and every step stays under FLOOR_Y.
 */
const NEST_STEP = 0.0005
const MAX_NEST = Math.floor((FLOOR_Y - AUTO_FLOOR_Y) / NEST_STEP) - 1

function RoomFloor({ polygon, y }: { polygon: Vec2[]; y: number }) {
  const geometry = useFloorGeometry(polygon, y)
  return <mesh geometry={geometry} material={floorMaterial('oak')} receiveShadow />
}

export function AutoFloors() {
  const rooms = useRooms(GROUND_LEVEL_ID)
  const heights = useMemo(() => {
    const largestFirst = [...rooms].sort((p, q) => Math.abs(signedArea(q.polygon)) - Math.abs(signedArea(p.polygon)))
    return new Map(largestFirst.map((room, rank) => [room.id, AUTO_FLOOR_Y + Math.min(rank, MAX_NEST) * NEST_STEP]))
  }, [rooms])
  return rooms.map((room) => <RoomFloor key={room.id} polygon={room.polygon} y={heights.get(room.id)!} />)
}
