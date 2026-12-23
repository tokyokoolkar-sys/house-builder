// The tops the knife draws on (SPEC v50 rules 6, 11): a level's drawn floors, platforms and sunken floors, its rooms'
// floors, its flat roofs and each plane face of its pitched ones, each as an outline on the plan at a height (a slope's
// rising across it), as it is drawn. Pure.
import { GROUND_LEVEL_ID, SLAB_THICKNESS } from '../../../core/constants'
import { pointInPolygon, signedArea } from '../../../core/geometry'
import { levelBase, levelTop } from '../../../core/levels'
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
import { fittedDormers, roofFaces } from '../../roofs/dormers'
import { pitchedEdgeFaces } from '../../roofs/pitchedFaces'
import { roofCuts } from '../../roofs/roofCuts'
import { drawnCone, drawnStyle } from '../../roofs/roofGeometry'
import { flatRoofOutline } from '../../roofs/surface'
import type { Point3 } from '../../../scene/arrowMath'
import type { Room } from '../../walls/rooms'
import { roomsFor } from '../../walls/useRooms'
import { TIGHTEST } from '../bend'
import { coneTopAt, slopeOf, type Cone } from '../cone'
import { yawAlong } from '../flat'
import { within, type Rim } from './inside'

/** What makes a top a slope: it rises by g·p over a point p of the plan. */
export interface Slope {
  /** which of its roof's planes it is (roofs/dormers RoofFace) */
  plane: number
  g: Vec2
  /** its slab from its top to its underside, straight down */
  drop: number
}

export interface FlatSurface extends Rim {
  on: ShapeHost['kind'] | 'room'
  id: Id
  levelId: Id
  /** its height in the house, metres; a slope's over the plan's origin (topAt) */
  y: number
  slope?: Slope
  /** a cone roof's: the whole of it is one top, its `y` the tip's height; `slope` is then the plane that touches it at a point (touching) */
  cone?: Cone
  /** its outline as drawn, a level one's wound so that an edge's inside lies at (dz, -dx) of it; a slope's in the parts it is drawn in */
  rings: Vec2[][]
  /** what a cut square into it goes through */
  into: number | false | 'none'
}

/** Its height over a point of the plan. */
export const topAt = ({ y, slope, cone }: Pick<FlatSurface, 'y' | 'slope' | 'cone'>, p: Vec2): number =>
  cone ? coneTopAt(cone, p) : slope ? y + slope.g.x * p.x + slope.g.z * p.z : y

/** The top as it lies at a point of the plan: a cone's with the plane that touches it there, any other as it is. */
export function touching(surface: FlatSurface, p: Vec2): FlatSurface {
  const { cone } = surface
  if (!cone) return surface
  const [x, z] = [cone.centre.x - p.x, cone.centre.z - p.z]
  const off = Math.hypot(x, z)
  const { tan } = slopeOf(cone)
  // At the tip itself there is none; nothing is let lie there.
  const g = off > 0 ? { x: (x / off) * tan, z: (z / off) * tan } : { x: tan, z: 0 }
  return { ...surface, slope: { plane: 0, g, drop: coneTopAt(cone, p) - cone.base } }
}

/** How a slope lies: unit and level along its eave, unit up it, unit out of it, and its angle. */
export function slopeAxes({ g }: Pick<Slope, 'g'>): { along: Point3; up: Point3; out: Point3; angle: number; yaw: number } {
  const tan = Math.hypot(g.x, g.z)
  const angle = Math.atan(tan)
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const climb = { x: g.x / tan, z: g.z / tan }
  const along = { x: -climb.z + 0, y: 0, z: climb.x + 0 }
  return { along, up: { x: climb.x * c, y: s, z: climb.z * c }, out: { x: -climb.x * s + 0, y: c, z: -climb.z * s + 0 }, angle, yaw: yawAlong(along) }
}

const wound = (ring: Vec2[]): Vec2[] => (signedArea(ring) > 0 ? [...ring].reverse() : ring)

/** How far down there is something to cut under a top `top` over its level's floor: to the ground, or through the slab. */
const under = (levelId: Id, top: number): FlatSurface['into'] => (top < 0 ? 'none' : levelId === GROUND_LEVEL_ID ? top : top + SLAB_THICKNESS)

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

/** less than this a metre across is level */
const LEVEL = 1e-6

/** points round the clearing about a cone's tip */
const TIP_POINTS = 24

/** A cone roof's one top, clear of its tip, and of the taller walls it is cut at (v51); null for any other roof. */
function coneSurface(doc: HouseDoc, roof: RoofShape): FlatSurface | null {
  const form = drawnCone(roof, levelTop(doc, roof.levelId), pitchedEdgeFaces(doc, roof))
  if (!form) return null
  const { center, radius, base, height, ring, cuts } = form
  const about = Array.from({ length: TIP_POINTS }, (_, i) => (i / TIP_POINTS) * 2 * Math.PI).map((turn) => ({ x: center.x + TIGHTEST * Math.cos(turn), z: center.z + TIGHTEST * Math.sin(turn) }))
  return { on: 'roof', id: roof.id, levelId: roof.levelId, y: base + height, cone: { centre: center, tip: base + height, base, radius }, rings: [wound(ring)], taken: [about, ...cuts.map((cut) => wound([...cut]))], into: height }
}

/** A pitched roof's plane faces, clear of its dormers; none for a cone. */
function roofSlopes(doc: HouseDoc, roof: RoofShape): FlatSurface[] {
  const [top, walls] = [levelTop(doc, roof.levelId), pitchedEdgeFaces(doc, roof)]
  const taken = fittedDormers(roof, top, walls).map(({ shape }) => shape.footprint)
  return roofFaces(roof, top, walls).map(({ plane, h, g, drop, polygons }) => {
    const tan = Math.hypot(g.x, g.z)
    return {
      on: 'roof',
      id: roof.id,
      levelId: roof.levelId,
      y: h,
      ...(tan > LEVEL ? { slope: { plane, g, drop } } : {}),
      rings: polygons,
      ...(taken.length ? { taken } : {}),
      into: drop / Math.hypot(1, tan),
    }
  })
}

const roofTops = (doc: HouseDoc, roof: RoofShape): FlatSurface[] => {
  const whole = roofSurface(doc, roof) ?? coneSurface(doc, roof)
  return whole ? [whole] : roofSlopes(doc, roof)
}

/** The tops of a floor or a roof: one, or a pitched roof's faces; none when it is gone. */
export function hostTops(doc: HouseDoc, { kind, id }: ShapeHost): FlatSurface[] {
  if (kind === 'floor') return Object.hasOwn(doc.floors, id) ? [floorSurface(doc, doc.floors[id])] : []
  return Object.hasOwn(doc.roofs, id) ? roofTops(doc, doc.roofs[id]) : []
}

/** Of a floor's or roof's tops, the one a shape with its middle at `p` lies on, as it lies there: a level one wherever that is. */
export function topUnder(tops: readonly FlatSurface[], p: Vec2): FlatSurface | null {
  if (tops.length === 1 && !tops[0].slope && !tops[0].cone) return tops[0]
  const found = tops.find((surface) => within(surface, p))
  return found ? touching(found, p) : null
}

/** The surface a floor or roof gives, a pitched roof's at a point of the plan; null when it is gone or has none there. */
export const hostSurface = (doc: HouseDoc, host: ShapeHost, p: Vec2 = { x: Infinity, z: Infinity }): FlatSurface | null => topUnder(hostTops(doc, host), p)

/** The level's drawn floors and roofs as surfaces, hidden ones left out. */
export const hostSurfaces = (doc: HouseDoc, levelId: Id): FlatSurface[] => [
  ...Object.values(doc.floors).flatMap((floor) => (floor.levelId === levelId && !isHidden(doc, 'floor', floor) ? [floorSurface(doc, floor)] : [])),
  ...Object.values(doc.roofs).flatMap((roof) => (roof.levelId === levelId && !isHidden(doc, 'roof', roof) ? roofTops(doc, roof) : [])),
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
      gaps: surface.on === 'roof' ? (surface.slope || surface.cone ? [] : roofCuts(doc, doc.roofs[surface.id], false)) : [...floorCuts(doc, doc.floors[surface.id]), ...stairs, ...over(surface.y)],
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
export const showsAt = ({ rings, gaps, taken = [] }: ShownSurface, p: Vec2): boolean =>
  rings.some((ring) => pointInPolygon(p, ring)) && ![...gaps, ...taken].some((gap) => pointInPolygon(p, gap))
