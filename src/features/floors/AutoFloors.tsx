// Oak floors for every room the walls enclose: flat on the ground, slabs on the levels
// above. Derived, never stored, never picked.
import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { AUTO_FLOOR_Y, FLOOR_Y, GROUND_LEVEL_ID } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { signedArea } from '../../core/geometry'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id, Vec2, Wall } from '../../core/types'
import { useRooms, type Room } from '../walls'
import { useFloorGeometry, useSlabHoles } from './floorGeometry'
import { floorMaterial } from './materials'
import { slabOutline, tallInto } from './slab'
import { SlabMesh } from './SlabMesh'

/**
 * A room inside a room is not a hole in the outer one (v1 has no holes), so
 * both floors cover the inner area. Smaller rooms sit a hair higher, so the
 * inner floor wins instead of flickering, and every step stays under FLOOR_Y.
 */
/** until v6 room finishes are drawn */
const ROOM_FLOOR = DEFAULT_FINISH.floor()

const NEST_STEP = 0.0005
const MAX_NEST = Math.floor((FLOOR_Y - AUTO_FLOOR_Y) / NEST_STEP) - 1

/** Each room's floor height above its level's floor. */
function useNestedHeights(rooms: readonly Room[]): Map<string, number> {
  return useMemo(() => {
    const largestFirst = [...rooms].sort((p, q) => Math.abs(signedArea(q.polygon)) - Math.abs(signedArea(p.polygon)))
    return new Map(largestFirst.map((room, rank) => [room.id, AUTO_FLOOR_Y + Math.min(rank, MAX_NEST) * NEST_STEP]))
  }, [rooms])
}

function RoomFloor({ polygon, y }: { polygon: Vec2[]; y: number }) {
  const geometry = useFloorGeometry(polygon, y)
  return <mesh geometry={geometry} material={floorMaterial(ROOM_FLOOR)} receiveShadow />
}

function RoomSlab({ polygon, holes, top, tall }: { polygon: Vec2[]; holes: Vec2[][]; top: number; tall: Wall[] }) {
  const outline = useMemo(() => slabOutline(polygon, tall), [polygon, tall])
  return <SlabMesh outline={outline} holes={holes} top={top} material={ROOM_FLOOR} />
}

function LevelSlabs({ levelId }: { levelId: Id }) {
  const { base, relation } = useLevelPlace(levelId)
  const rooms = useRooms(levelId)
  const holes = useSlabHoles(levelId)
  const heights = useNestedHeights(rooms)
  const tall = useHouse(useShallow((s) => tallInto(s.doc, levelId)))
  if (relation === 'above') return null
  return (
    <group position-y={base}>
      {rooms.map((room) => (
        <RoomSlab key={room.id} polygon={room.polygon} holes={holes} top={heights.get(room.id)!} tall={tall} />
      ))}
    </group>
  )
}

export function AutoFloors() {
  const rooms = useRooms(GROUND_LEVEL_ID)
  const heights = useNestedHeights(rooms)
  const upper = useHouse(useShallow((s) => s.doc.levels.slice(1).map((level) => level.id)))
  return (
    <>
      {rooms.map((room) => (
        <RoomFloor key={room.id} polygon={room.polygon} y={heights.get(room.id)!} />
      ))}
      {upper.map((levelId) => (
        <LevelSlabs key={levelId} levelId={levelId} />
      ))}
    </>
  )
}
