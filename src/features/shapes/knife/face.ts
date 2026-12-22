// A face as the knife sees it (SPEC v10 Q15): one side of a straight wall, v50: or the top of a floor or a roof. A
// plane in the house with an outline on it. Points on it are (along, up): on a wall x metres from its a end and z metres
// up from its floor; on a floor x metres along the edge the outline lines up with and z metres in from it, on a
// slope x metres along its eave and z metres up it. Pure.
import type { Ray } from 'three'
import { wallSides, wallThickness } from '../../../core/wallFaces'
import { bottomOf, levelBase, wallTop } from '../../../core/levels'
import type { HouseDoc, Id, Side, Vec2 } from '../../../core/types'
import type { Point3 } from '../../../scene/arrowMath'
import { arcLength, arcOf, leftNormalAt, tangentAt } from '../../walls/arc'
import type { CutInto } from '../push'
import { snapTo } from '../wallSnap'
import { nearestEdge, within, type Rim } from './inside'
import { hostTops, shownSurfaces, showsAt, slopeAxes, topAt, type FlatSurface, type Slope } from './surfaces'

/** A wall and one of its sides. */
export interface WallFaceRef {
  wallId: Id
  side: Side
}
/** v50: a top, and the edge of its drawn outline that a drawing on it lines up with; a slope's always lines up with its eave. */
export interface FlatFaceRef {
  on: FlatSurface['on']
  id: Id
  levelId: Id
  edge: number
  /** a slope: which of its roof's planes */
  plane?: number
}
export type FaceRef = WallFaceRef | FlatFaceRef

export const onWall = (ref: FaceRef): ref is WallFaceRef => 'wallId' in ref
export const sameFace = (p: FaceRef, q: FaceRef): boolean =>
  onWall(p) ? onWall(q) && p.wallId === q.wallId && p.side === q.side : !onWall(q) && p.on === q.on && p.id === q.id && p.edge === q.edge && p.plane === q.plane

export interface Face {
  ref: FaceRef
  levelId: Id
  /** the point (0, 0) of the face, in the house */
  origin: Point3
  /** unit, the way x runs on it */
  along: Point3
  /** unit, the way z runs on it */
  up: Point3
  /** unit, out of it */
  out: Point3
  /** where on it an outline may lie, in its own points */
  rim: Rim
  /** what a cut goes into behind it */
  into: CutInto
}

/** The face as the house has it; null when what it is on is gone, or is a curved wall (the knife works on straight ones). */
export const faceOf = (doc: HouseDoc, ref: FaceRef): Face | null => (onWall(ref) ? wallFace(doc, ref) : flatFace(doc, ref))

function wallFace(doc: HouseDoc, ref: WallFaceRef): Face | null {
  const { wallId, side } = ref
  const wall = Object.hasOwn(doc.walls, wallId) ? doc.walls[wallId] : undefined
  if (!wall || arcOf(wall)) return null
  const along = tangentAt(wall, 0)
  const left = leftNormalAt(wall, 0)
  const out = side === 'left' ? left : { x: -left.x + 0, z: -left.z + 0 }
  const half = wallSides(wall)[side]
  // v13: a wall on a platform starts at its own bottom.
  const [length, bottom, top] = [arcLength(wall), bottomOf(wall), wallTop(doc, wall)]
  return {
    ref: { wallId, side },
    levelId: wall.levelId,
    origin: { x: wall.a.x + out.x * half, y: levelBase(doc, wall.levelId), z: wall.a.z + out.z * half },
    along: { x: along.x, y: 0, z: along.z },
    up: { x: 0, y: 1, z: 0 },
    out: { x: out.x, y: 0, z: out.z },
    rim: {
      rings: [
        [
          { x: 0, z: bottom },
          { x: length, z: bottom },
          { x: length, z: top },
          { x: 0, z: top },
        ],
      ],
    },
    into: wallThickness(wall),
  }
}

/** A flat top's face, laid out from the start of one of its edges. */
function flatFace(doc: HouseDoc, ref: FlatFaceRef): Face | null {
  const tops = ref.on === 'room' ? shownSurfaces(doc, ref.levelId).filter(({ on, id }) => on === 'room' && id === ref.id) : hostTops(doc, { kind: ref.on, id: ref.id })
  const surface = tops.find(({ slope }) => slope?.plane === ref.plane)
  if (!surface) return null
  if (surface.slope) return slopeFace(ref, surface, surface.slope)
  if (ref.edge >= surface.rings[0].length) return null
  const { rings: [ring], taken, y } = surface
  const [a, b] = [ring[ref.edge], ring[(ref.edge + 1) % ring.length]]
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length === 0) return null
  const along = { x: (b.x - a.x) / length, y: 0, z: (b.z - a.z) / length }
  const up = { x: along.z, y: 0, z: -along.x + 0 }
  const own = (p: Vec2): Vec2 => ({ x: (p.x - a.x) * along.x + (p.z - a.z) * along.z, z: (p.x - a.x) * up.x + (p.z - a.z) * up.z })
  return {
    ref,
    levelId: surface.levelId,
    origin: { x: a.x, y, z: a.z },
    along,
    up,
    out: { x: 0, y: 1, z: 0 },
    rim: { rings: [ring.map(own)], ...(taken ? { taken: taken.map((one) => one.map(own)) } : {}) },
    into: surface.into,
  }
}

/** A slope's face, laid out from the start of its eave: its lowest point, the first of a level eave's. */
function slopeFace(ref: FlatFaceRef, surface: FlatSurface, slope: Slope): Face {
  const { along, up, out } = slopeAxes(slope)
  const flat = Math.hypot(up.x, up.z)
  const across = (p: Vec2) => p.x * along.x + p.z * along.z
  const climbed = (p: Vec2) => (p.x * up.x + p.z * up.z) / flat
  const corners = surface.rings.flat()
  const foot = Math.min(...corners.map(climbed))
  const start = corners.filter((p) => climbed(p) < foot + 1e-6).reduce((a, p) => (across(p) < across(a) ? p : a))
  const own = (p: Vec2): Vec2 => ({ x: across(p) - across(start), z: (climbed(p) - climbed(start)) / flat })
  return {
    ref,
    levelId: surface.levelId,
    origin: { x: start.x, y: topAt(surface, start), z: start.z },
    along,
    up,
    out,
    rim: { rings: surface.rings.map((ring) => ring.map(own)), ...(surface.taken ? { taken: surface.taken.map((one) => one.map(own)) } : {}) },
    into: surface.into,
  }
}

const dot = (p: Point3, q: Point3) => p.x * q.x + p.y * q.y + p.z * q.z

/** Where the ray meets the face's plane, as (along, up); null when it runs along the plane or meets it behind its start. */
export function faceHit({ origin, along, up, out }: Face, { origin: from, direction }: Ray): Vec2 | null {
  const facing = dot(direction, out)
  if (Math.abs(facing) < 1e-9) return null
  const t = dot({ x: origin.x - from.x, y: origin.y - from.y, z: origin.z - from.z }, out) / facing
  if (t < 0) return null
  const at = { x: from.x + direction.x * t - origin.x, y: from.y + direction.y * t - origin.y, z: from.z + direction.z * t - origin.z }
  return { x: dot(at, along), z: dot(at, up) }
}

/** A point of the face in the house, `lift` metres out of the face. */
export function faceWorld({ origin, along, up, out }: Face, { x, z }: Vec2, lift = 0): [x: number, y: number, z: number] {
  return [
    origin.x + along.x * x + up.x * z + out.x * lift,
    origin.y + along.y * x + up.y * z + out.y * lift,
    origin.z + along.z * x + up.z * z + out.z * lift,
  ]
}

/** Whether a point lies on the face, its edge included. */
export const onFace = (face: Face, p: Vec2): boolean => within(face.rim, p)

/** The point on the face's own grid: along from its start, up from its floor or in from its edge. */
export const snapOnFace = ({ x, z }: Vec2, step: number): Vec2 => ({ x: snapTo(x, step), z: snapTo(z, step) })

/** A top under the pointer: the face lined up with the edge nearest the point, a slope's with its eave, and how far along the ray it is. */
export interface FlatHit {
  ref: FlatFaceRef
  distance: number
}

/** The nearest top of a level the ray meets from outside; roofs are left out where none is drawn (the plan). */
export function flatHit(doc: HouseDoc, levelId: Id, { origin, direction }: Ray, roofs = true): FlatHit | null {
  let best: FlatHit | null = null
  for (const surface of shownSurfaces(doc, levelId)) {
    if (surface.on === 'roof' && !roofs) continue
    // How fast the ray nears the top: a slope is also met by a ray that is level, or climbs less than it does.
    const { slope } = surface
    const falls = slope ? direction.y - slope.g.x * direction.x - slope.g.z * direction.z : direction.y
    if (falls >= -1e-9) continue
    const distance = (topAt(surface, origin) - origin.y) / falls
    const at = { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance }
    if (distance <= 0 || (best && distance >= best.distance) || !showsAt(surface, at)) continue
    best = { ref: { on: surface.on, id: surface.id, levelId, edge: slope ? 0 : nearestEdge(surface.rings[0], at).edge, ...(slope ? { plane: slope.plane } : {}) }, distance }
  }
  return best
}
