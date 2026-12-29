// What a room shows: its floor and ceiling finishes, and the finish of the edge of the slab above it.
// Pure lookups on the doc, plus hooks that re-render a component only when the answer changes.
import { useMemo } from 'react'
import { levelBelow, levelOf } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorFinish, FloorShape, HouseDoc, Id, Vec2, WallFinish } from '../../core/types'
import { DEFAULT_ROOM, roomAt, roomFinishFor } from '../rooms/roomFinish'
import { roomsFor } from '../walls/useRooms'
import type { Room } from '../walls/rooms'

export interface RoomLook {
  floor: FloorFinish
  ceiling: WallFinish
}

/** A room's floor and ceiling: what is pinned in it, else oak and chalk. */
export function roomLook(doc: HouseDoc, levelId: Id, room: Room): RoomLook {
  const pinned = roomFinishFor(doc, levelId, room)
  return { floor: pinned?.floor ?? DEFAULT_ROOM.floor, ceiling: pinned?.ceiling ?? DEFAULT_ROOM.ceiling }
}

/**
 * Points strictly inside the polygon, which need not be convex, the likeliest first: spots along a few
 * horizontal lines through it, those on its widest stretches in front. The centroid of a concave room
 * can lie outside it.
 */
export function interiorPoints(polygon: readonly Vec2[]): Vec2[] {
  const zs = polygon.map((p) => p.z)
  const [low, high] = [Math.min(...zs), Math.max(...zs)]
  const found: { width: number; point: Vec2 }[] = []
  // Odd fractions, so a line seldom runs through a vertex.
  for (const fraction of [0.5, 0.37, 0.63, 0.23, 0.77, 0.11, 0.89]) {
    const z = low + (high - low) * fraction
    const crossings: number[] = []
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      if (a.z > z === b.z > z) return
      crossings.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x))
    })
    crossings.sort((p, q) => p - q)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const width = crossings[i + 1] - crossings[i]
      for (const along of [0.5, 0.25, 0.75]) found.push({ width: width * (along === 0.5 ? 1 : 0.5), point: { x: crossings[i] + width * along, z } })
    }
  }
  const points = found.sort((p, q) => q.width - p.width).map(({ point }) => point)
  return points.length ? points : [{ x: polygon[0].x, z: polygon[0].z }]
}

/** The likeliest point inside the polygon. */
export const interiorPoint = (polygon: readonly Vec2[]): Vec2 => interiorPoints(polygon)[0]

/**
 * The finish of the edge of an upper room's slab: the level's own, when set. Else the ceiling of a room of
 * the level below that contains a point inside this room (the first of its interior points that lies in one).
 * Chalk when no room of the level below does, or there is no level below.
 * Gives a stored or shared object, never a fresh one, so it can stand in a store selector.
 */
export function slabEdgeFinish(doc: HouseDoc, levelId: Id, polygon: readonly Vec2[]): WallFinish {
  const below = levelBelow(doc, levelId)
  if (!below) return DEFAULT_ROOM.ceiling
  const own = levelOf(doc, levelId).slabEdge
  if (own) return own
  const rooms = roomsFor(doc, below.id)
  for (const point of interiorPoints(polygon)) {
    const room = roomAt(rooms, point)
    if (room) return roomLook(doc, below.id, room).ceiling
  }
  return DEFAULT_ROOM.ceiling
}

/** v56 (SPEC v56 rule 2): what the edge of an upper room's slab wears, and whether that is a paint of its own or its storey's, which goes before a wall's. */
export interface SlabEdge {
  finish: WallFinish
  painted: boolean
}

/** v56: the room's own edge, else its storey's or what stands in for it (slabEdgeFinish). */
export function roomEdge(doc: HouseDoc, levelId: Id, room: Room): SlabEdge {
  const own = levelBelow(doc, levelId) ? roomFinishFor(doc, levelId, room)?.edge : undefined
  return { finish: own ?? slabEdgeFinish(doc, levelId, room.polygon), painted: !!(own ?? levelOf(doc, levelId).slabEdge) }
}

/** v56: a flat drawn floor's own edge, else its storey's, else the chalk of an unpainted wall. */
export function floorEdge(doc: HouseDoc, floor: Pick<FloorShape, 'edge' | 'levelId'>): SlabEdge {
  const own = floor.edge ?? doc.levels.find((level) => level.id === floor.levelId)?.slabEdge
  return { finish: own ?? DEFAULT_ROOM.ceiling, painted: !!own }
}

/** A selector's answer as text, so that it is the same string until the finish itself changes. */
function useStable<T>(read: (doc: HouseDoc) => T): T {
  const key = useHouse((s) => JSON.stringify(read(s.doc)))
  return useMemo(() => JSON.parse(key) as T, [key])
}

/** The room's floor and ceiling; the same object until one of them changes. */
export const useRoomLook = (levelId: Id, room: Room): RoomLook => useStable((doc) => roomLook(doc, levelId, room))

/** What the edge of this upper room's slab wears. */
export const useRoomEdge = (levelId: Id, room: Room): SlabEdge => useStable((doc) => roomEdge(doc, levelId, room))

/** What a drawn floor's edge wears. */
export const useFloorEdge = (floor: FloorShape): SlabEdge => useStable((doc) => floorEdge(doc, floor))
