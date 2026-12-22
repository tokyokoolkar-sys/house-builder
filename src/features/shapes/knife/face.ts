// A face as the knife sees it (SPEC v10 Q15): one side of a wall, v50: or the top of a floor or a roof. A
// plane in the house with an outline on it, or a curved wall's side unrolled (rule 16). Points on it are (along, up): on a wall x metres along that face from its a end and z
// metres up from its floor; on a floor x metres along the edge the outline lines up with and z metres in from it, on a
// slope x metres along its eave and z metres up it. Pure.
import type { Ray } from 'three'
import { wallSides, wallThickness } from '../../../core/wallFaces'
import { bottomOf, levelBase, wallTop } from '../../../core/levels'
import type { HouseDoc, Id, Side, Vec2 } from '../../../core/types'
import type { Point3 } from '../../../scene/arrowMath'
import { arcLength, leftNormalAt, tangentAt } from '../../walls/arc'
import { bendStep, bent, bentOut, faceRadius, faceScale, TIGHTEST } from '../bend'
import { coneDistance, coneOut, conePoint, onConeAt, rolled, sheetPath, slopeOf, tipClear, unrolled, widestTurn, type Cone, type Sheet } from '../cone'
import type { CutInto } from '../push'
import { snapTo } from '../wallSnap'
import { nearestEdge, within, type Rim } from './inside'
import { hostTops, shownSurfaces, showsAt, slopeAxes, topAt, touching, type FlatSurface, type Slope } from './surfaces'

/** A wall and one of its sides. */
export interface WallFaceRef {
  wallId: Id
  side: Side
}
/** v50: a top, and the edge of its drawn outline that a drawing on it lines up with; a slope's always lines up with its eave, a cone's with the piece of its eave below. */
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
  /** a curved wall's: its radius (shapes/bend) and how long it is; `origin`, `along` and `out` are those at its start */
  curve?: { radius: number; length: number }
  /** a cone roof's: it, and the sheet its points are on, which touches it along the line up from (0, 0) (shapes/cone) */
  cone?: { of: Cone; sheet: Sheet }
}

/** The face as the house has it; null when what it is on is gone, or is a curved wall's inside that has no room to draw on. */
export const faceOf = (doc: HouseDoc, ref: FaceRef): Face | null => (onWall(ref) ? wallFace(doc, ref) : flatFace(doc, ref))

function wallFace(doc: HouseDoc, ref: WallFaceRef): Face | null {
  const { wallId, side } = ref
  const wall = Object.hasOwn(doc.walls, wallId) ? doc.walls[wallId] : undefined
  const curve = wall ? faceRadius(wall, side) : null
  if (!wall || (curve && curve.bows * curve.radius < TIGHTEST)) return null
  const along = tangentAt(wall, 0)
  const left = leftNormalAt(wall, 0)
  const out = side === 'left' ? left : { x: -left.x + 0, z: -left.z + 0 }
  const half = wallSides(wall)[side]
  // v13: a wall on a platform starts at its own bottom.
  const [length, bottom, top] = [arcLength(wall) * faceScale(wall, side), bottomOf(wall), wallTop(doc, wall)]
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
    ...(curve ? { curve: { radius: curve.radius, length } } : {}),
  }
}

/** A flat top's face, laid out from the start of one of its edges. */
function flatFace(doc: HouseDoc, ref: FlatFaceRef): Face | null {
  const tops = ref.on === 'room' ? shownSurfaces(doc, ref.levelId).filter(({ on, id }) => on === 'room' && id === ref.id) : hostTops(doc, { kind: ref.on, id: ref.id })
  const surface = tops.find(({ slope }) => slope?.plane === ref.plane)
  if (!surface) return null
  if (surface.slope) return slopeFace(ref, surface, surface.slope)
  if (ref.edge >= surface.rings[0].length) return null
  if (surface.cone) return coneFace(ref, surface, surface.cone)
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

/** A cone's face, unrolled from the middle of a piece of its eave: x round it there, z up to the tip. */
function coneFace(ref: FlatFaceRef, surface: FlatSurface, cone: Cone): Face {
  const [ring] = surface.rings
  const [a, b] = [ring[ref.edge], ring[(ref.edge + 1) % ring.length]]
  const [x, z] = [(a.x + b.x) / 2 - cone.centre.x, (a.z + b.z) / 2 - cone.centre.z]
  const off = Math.hypot(x, z)
  const foot = { x: cone.centre.x + (x / off) * cone.radius, z: cone.centre.z + (z / off) * cone.radius }
  const { along, up, out } = slopeAxes(touching(surface, foot).slope!)
  const { cos, sin, far } = slopeOf(cone)
  const sheet: Sheet = { tip: { x: 0, z: far }, up: { x: 0, z: 1 }, cos, sin }
  // Between the eave and the clearing round the tip, as far round as an outline may go. The eave a hair out, so that its curve is within its pieces.
  const widest = widestTurn(cos) / cos
  const n = Math.ceil(widest / Math.min(0.05, bendStep(far) / far))
  const round = (out: number) => Array.from({ length: 2 * n + 1 }, (_, i) => unrolled(sheet, { turn: ((i - n) / n) * widest, far: out }))
  return {
    ref,
    levelId: surface.levelId,
    origin: { x: foot.x, y: cone.base, z: foot.z },
    along,
    up,
    out,
    rim: { rings: [[...round(far / Math.cos((widest * cos) / n / 2)), ...round(tipClear(cos)).reverse()]] },
    into: surface.into,
    cone: { of: cone, sheet },
  }
}

const dot = (p: Point3, q: Point3) => p.x * q.x + p.y * q.y + p.z * q.z

/**
 * Where the ray meets a curved face's whole circle: of its two places, one on the face and seen from outside it if there
 * is any, else one at least seen from outside, else at least on the face, else the nearer.
 */
function curveHit({ origin, along, out }: Face, { radius, length }: { radius: number; length: number }, { origin: from, direction }: Ray): Vec2 | null {
  const away = { x: from.x - origin.x, y: 0, z: from.z - origin.z }
  // On the plan, about the circle's middle.
  const [px, pz, vx, vz] = [dot(away, along), dot(away, out) + radius, dot(direction, along), dot(direction, out)]
  const [a, b, c] = [vx * vx + vz * vz, px * vx + pz * vz, px * px + pz * pz - radius * radius]
  const root = b * b - a * c
  if (a < 1e-12 || root < 0) return null
  const [way, round] = [Math.sign(radius), 2 * Math.PI * Math.abs(radius)]
  const found = [-1, 1].flatMap((sign) => {
    const t = (-b + sign * Math.sqrt(root)) / a
    if (t < 0) return []
    const [x, z] = [px + vx * t, pz + vz * t]
    const turned = Math.abs(radius) * Math.atan2(x * way, z * way) * way
    // Counted from the start of the face, past its far end or short of its near one, whichever is nearer.
    const u = turned < 0 ? turned + round : turned
    const at = u - length > (round - length) / 2 ? u - round : u
    const rank = (at >= -SLACK && at <= length + SLACK ? 1 : 0) + ((vx * x + vz * z) * way < 0 ? 2 : 0)
    return [{ at: { x: at, z: from.y + direction.y * t - origin.y }, rank }]
  })
  return found.length === 0 ? null : found.reduce((best, one) => (one.rank > best.rank ? one : best)).at
}

const SLACK = 1e-6

/** Where the ray meets the face, as (along, up), on it or off its edge; null when it runs along its plane, misses its curve or meets it behind its start. */
export function faceHit(face: Face, ray: Ray): Vec2 | null {
  if (face.curve) return curveHit(face, face.curve, ray)
  const { origin, along, up, out } = face
  if (face.cone) {
    const t = coneDistance(face.cone.of, ray.origin, ray.direction)
    if (t === null) return null
    const from = { x: ray.origin.x + ray.direction.x * t - origin.x, y: ray.origin.y + ray.direction.y * t - origin.y, z: ray.origin.z + ray.direction.z * t - origin.z }
    return unrolled(face.cone.sheet, onConeAt(face.cone.sheet, { x: dot(from, along), y: dot(from, up), z: dot(from, out) }))
  }
  const { origin: from, direction } = ray
  const facing = dot(direction, out)
  if (Math.abs(facing) < 1e-9) return null
  const t = dot({ x: origin.x - from.x, y: origin.y - from.y, z: origin.z - from.z }, out) / facing
  if (t < 0) return null
  const at = { x: from.x + direction.x * t - origin.x, y: from.y + direction.y * t - origin.y, z: from.z + direction.z * t - origin.z }
  return { x: dot(at, along), z: dot(at, up) }
}

/** A point of the face in the house, `lift` metres out of the face. */
export function faceWorld({ origin, along, up, out, curve, cone }: Face, p: Vec2, lift = 0): [x: number, y: number, z: number] {
  let { x, z } = p
  if (curve) ({ x, z: lift } = bent(x, lift, curve.radius))
  if (cone) {
    const on = rolled(cone.sheet, p)
    const [at, way] = [conePoint(cone.sheet, on), coneOut(cone.sheet, on.turn)]
    ;[x, z, lift] = [at.x + way.x * lift, at.y + way.y * lift, at.z + way.z * lift]
  }
  return [
    origin.x + along.x * x + up.x * z + out.x * lift,
    origin.y + along.y * x + up.y * z + out.y * lift,
    origin.z + along.z * x + up.z * z + out.z * lift,
  ]
}

/** The way out of the face at a point of it. */
export function faceOut({ along, up, out, curve, cone }: Face, p: Vec2): Point3 {
  const { x } = p
  if (cone) {
    const way = coneOut(cone.sheet, rolled(cone.sheet, p).turn)
    const at = (axis: 'x' | 'y' | 'z') => along[axis] * way.x + up[axis] * way.y + out[axis] * way.z
    return { x: at('x'), y: at('y'), z: at('z') }
  }
  if (!curve) return out
  const { x: a, z: b } = bentOut(x, curve.radius)
  return { x: along.x * a + out.x * b, y: 0, z: along.z * a + out.z * b }
}

/** A line on the face through these points, with as many more between them as a curve asks. */
export function facePath({ curve, cone }: Face, points: readonly Vec2[]): Vec2[] {
  if (cone) return sheetPath(cone.sheet, points, false)
  if (!curve) return [...points]
  const step = bendStep(curve.radius)
  return points.flatMap((p, i) => {
    const q = points[i + 1]
    const n = q ? Math.max(1, Math.ceil(Math.abs(q.x - p.x) / step)) : 1
    return Array.from({ length: n }, (_, k) => (k === 0 ? p : { x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n }))
  })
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
    if (surface.cone) {
      // Met at its tip too, where nothing may be drawn: what is under it is not seen there.
      const distance = coneDistance(surface.cone, origin, direction)
      if (distance === null || (best && distance >= best.distance)) continue
      const at = { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance }
      if (within({ rings: surface.rings }, at)) best = { ref: { on: 'roof', id: surface.id, levelId, edge: nearestEdge(surface.rings[0], at).edge }, distance }
      continue
    }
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
