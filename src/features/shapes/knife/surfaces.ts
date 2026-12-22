// The flat tops the knife draws on (SPEC v50 rule 6): a level's drawn floors, platforms and sunken floors, its rooms'
// floors and its flat roofs, each as an outline on the plan at a height, as it is drawn. Pure.
import { GROUND_LEVEL_ID, SLAB_THICKNESS } from '../../../core/constants'
import { pointInPolygon, signedArea } from '../../../core/geometry'
import { levelBase } from '../../../core/levels'
import { isHidden } from '../../../core/lockFlags'
import { roofTop } from '../../../core/parapets'
import type { FloorShape, HouseDoc, Id, RoofShape, ShapeHost, Vec2 } from '../../../core/types'
import { drawnFloorTop, drawnOutline } from '../../floors/flush'
import { floorCuts } from '../../floors/fit'
import { floorOutline } from '../../floors/floorOutline'
import { pitsInRoom } from '../../floors/groundPits'
import { roomFloorHeights } from '../../floors/platformGeometry'
import { roomWalls, slabHoles, stairHoles } from '../../floors/slab'
import { faceRing } from '../../rooms/roomArea'
import { roofCuts } from '../../roofs/roofCuts'
import { drawnStyle } from '../../roofs/roofGeometry'
import { flatRoofOutline } from '../../roofs/surface'
import type { Room } from '../../walls/rooms'
import { roomsFor } from '../../walls/useRooms'
import type { CutInto } from '../push'
import type { Rim } from './inside'

export interface FlatSurface extends Rim {
  on: ShapeHost['kind'] | 'room'
  id: Id
  levelId: Id
  /** its height in the house, metres */
  y: number
  /** its outline as drawn, wound so that an edge's inside lies at (dz, -dx) of it */
  rings: [Vec2[]]
  /** how deep a cut into it goes */
  into: CutInto
}

const wound = (ring: Vec2[]): Vec2[] => (signedArea(ring) > 0 ? [...ring].reverse() : ring)

/** How far down there is something to cut under a top `top` over its level's floor: to the ground, or through the slab. */
const under = (levelId: Id, top: number): CutInto => (top < 0 ? 'none' : levelId === GROUND_LEVEL_ID ? top : top + SLAB_THICKNESS)

/** Where a drawn floor's top stands over its level's floor (FloorMeshes). */
export const floorTop = (doc: HouseDoc, floor: FloorShape): number => (floor.height === 0 ? drawnFloorTop(roomsFor(doc, floor.levelId), floorOutline(floor)) : floor.height)

export function floorSurface(doc: HouseDoc, floor: FloorShape): FlatSurface {
  const top = floorTop(doc, floor)
  return { on: 'floor', id: floor.id, levelId: floor.levelId, y: levelBase(doc, floor.levelId) + top, rings: [wound(drawnOutline(doc, floor))], into: under(floor.levelId, top) }
}

/** A flat roof's top; null for any other style, which has none. */
export function roofSurface(doc: HouseDoc, roof: RoofShape): FlatSurface | null {
  if (drawnStyle(roof) !== 'flat') return null
  return { on: 'roof', id: roof.id, levelId: roof.levelId, y: roofTop(doc, roof), rings: [wound(flatRoofOutline(doc, roof))], into: roof.slabThickness }
}

/** A room's floor, up to its walls' faces, less the rooms inside it; null when they leave no floor. */
function roomSurface(doc: HouseDoc, levelId: Id, room: Room, top: number, inner: Vec2[][]): FlatSurface | null {
  const ring = faceRing(room.polygon, roomWalls(doc, room.wallIds))
  if (signedArea(ring) <= 0) return null
  return { on: 'room', id: room.id, levelId, y: levelBase(doc, levelId) + top, rings: [wound(ring)], ...(inner.length ? { taken: inner } : {}), into: under(levelId, top) }
}

/** The surface a floor or roof gives; null when it is gone or has none. */
export function hostSurface(doc: HouseDoc, { kind, id }: ShapeHost): FlatSurface | null {
  if (kind === 'floor') return Object.hasOwn(doc.floors, id) ? floorSurface(doc, doc.floors[id]) : null
  return Object.hasOwn(doc.roofs, id) ? roofSurface(doc, doc.roofs[id]) : null
}

/** The level's drawn floors and flat roofs as surfaces, hidden ones left out. */
export const hostSurfaces = (doc: HouseDoc, levelId: Id): FlatSurface[] => [
  ...Object.values(doc.floors).flatMap((floor) => (floor.levelId === levelId && !isHidden(doc, 'floor', floor) ? [floorSurface(doc, floor)] : [])),
  ...Object.values(doc.roofs).flatMap((roof) => (roof.levelId === levelId && !isHidden(doc, 'roof', roof) ? (roofSurface(doc, roof) ?? []) : [])),
]

export function roomSurfaces(doc: HouseDoc, levelId: Id): FlatSurface[] {
  const rooms = roomsFor(doc, levelId)
  const heights = roomFloorHeights(rooms)
  const inside = (one: Room, other: Room) => one !== other && one.polygon.every((p) => pointInPolygon(p, other.polygon))
  return rooms.flatMap((room) => roomSurface(doc, levelId, room, heights.get(room.id)!, rooms.filter((one) => inside(one, room)).map(({ polygon }) => polygon)) ?? [])
}

/** A surface with what is open in it, or covered by something standing on it: the pointer meets nothing of it there. */
export interface ShownSurface extends FlatSurface {
  gaps: Vec2[][]
}

const shown = new WeakMap<HouseDoc, Map<Id, ShownSurface[]>>()

/** The tops of a level as they are seen, worked out once per stored house. */
export function shownSurfaces(doc: HouseDoc, levelId: Id): ShownSurface[] {
  let levels = shown.get(doc)
  if (!levels) shown.set(doc, (levels = new Map()))
  let found = levels.get(levelId)
  if (found) return found
  const hosts = hostSurfaces(doc, levelId)
  // A platform hides what lies under it: its sides are not its top, and not the floor behind them either.
  const platforms = hosts.filter(({ on, id }) => on === 'floor' && doc.floors[id].height > 0)
  const over = (y: number) => platforms.filter((platform) => platform.y > y + 1e-6).map(({ rings }) => rings[0])
  const stairs = stairHoles(doc, levelId)
  const holes = slabHoles(doc, levelId)
  found = [
    ...hosts.map((surface): ShownSurface => ({
      ...surface,
      // The level above is not shown while this one is worked on, so it takes nothing from a roof.
      gaps: surface.on === 'roof' ? roofCuts(doc, doc.roofs[surface.id], false) : [...floorCuts(doc, doc.floors[surface.id]), ...stairs, ...over(surface.y)],
    })),
    ...roomSurfaces(doc, levelId).map((surface): ShownSurface => {
      const pits = levelId === GROUND_LEVEL_ID ? pitsInRoom(doc, roomsFor(doc, levelId).find((room) => room.id === surface.id)!.polygon) : []
      return { ...surface, gaps: [...pits, ...holes, ...over(surface.y)] }
    }),
  ]
  levels.set(levelId, found)
  return found
}

/** Whether the pointer meets this surface at a point of its plane. */
export const showsAt = ({ rings, gaps }: ShownSurface, p: Vec2): boolean => rings.some((ring) => pointInPolygon(p, ring)) && !gaps.some((gap) => pointInPolygon(p, gap))
