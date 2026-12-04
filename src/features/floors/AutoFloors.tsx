// Oak floors for every room the walls enclose. Derived, never stored, never picked.
import { AUTO_FLOOR_Y } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import { useFloorGeometry } from './floorGeometry'
import { floorMaterial } from './materials'
import { useRooms } from '../walls'

function RoomFloor({ polygon }: { polygon: Vec2[] }) {
  const geometry = useFloorGeometry(polygon, AUTO_FLOOR_Y)
  return <mesh geometry={geometry} material={floorMaterial('oak')} receiveShadow />
}

export function AutoFloors() {
  return useRooms().map((room) => <RoomFloor key={room.id} polygon={room.polygon} />)
}
