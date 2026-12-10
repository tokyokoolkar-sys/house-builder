// A straight wall's face as the knife sees it (SPEC v10 Q15): a rectangle on one side of the wall, from its a end to
// its b end and from its floor to its top. Points on it are (along, up): x metres from the wall's a end, z metres up
// from its floor. Pure.
import type { Ray } from 'three'
import { wallSides, wallThickness } from '../../../core/wallFaces'
import { bottomOf, levelBase, wallTop } from '../../../core/levels'
import type { HouseDoc, Id, Side, Vec2 } from '../../../core/types'
import { arcLength, arcOf, leftNormalAt, tangentAt } from '../../walls/arc'
import { snapTo } from '../wallSnap'

/** float noise allowed on the face's edges, which are part of it */
const EDGE_SLACK = 1e-9

/** Which face: a wall and one of its sides. */
export interface FaceRef {
  wallId: Id
  side: Side
}

export interface Face extends FaceRef {
  /** the face's corner at the wall's a end, on its floor, in the world */
  origin: { x: number; y: number; z: number }
  /** unit, a → b */
  along: Vec2
  /** unit, out of the face */
  out: Vec2
  /** metres from a to b */
  length: number
  /** metres from the floor to the wall's top */
  top: number
  /** v13: metres from the floor to the wall's bottom (on a platform); the face starts there */
  bottom: number
  /** the wall's thickness (v12), how deep a cut can go */
  thickness: number
}

/** The face of a straight wall; null when the wall is gone or curved (the knife works on straight walls only). */
export function faceOf(doc: HouseDoc, { wallId, side }: FaceRef): Face | null {
  const wall = Object.hasOwn(doc.walls, wallId) ? doc.walls[wallId] : undefined
  if (!wall || arcOf(wall)) return null
  const along = tangentAt(wall, 0)
  const left = leftNormalAt(wall, 0)
  const out = side === 'left' ? left : { x: -left.x + 0, z: -left.z + 0 }
  const half = wallSides(wall)[side]
  return {
    wallId,
    side,
    origin: { x: wall.a.x + out.x * half, y: levelBase(doc, wall.levelId), z: wall.a.z + out.z * half },
    along,
    out,
    length: arcLength(wall),
    top: wallTop(doc, wall),
    bottom: bottomOf(wall),
    thickness: wallThickness(wall),
  }
}

/** Where the ray meets the face's plane, as (along, up); null when it runs along the plane or meets it behind its start. */
export function faceHit(face: Face, { origin: from, direction }: Ray): Vec2 | null {
  const { origin, out, along } = face
  const facing = direction.x * out.x + direction.z * out.z
  if (Math.abs(facing) < 1e-9) return null
  const t = ((origin.x - from.x) * out.x + (origin.z - from.z) * out.z) / facing
  if (t < 0) return null
  const x = from.x + direction.x * t - origin.x
  const z = from.z + direction.z * t - origin.z
  return { x: x * along.x + z * along.z, z: from.y + direction.y * t - origin.y }
}

/** A point of the face in the world, `lift` metres out of the face. */
export function faceWorld(face: Face, { x, z }: Vec2, lift = 0): [x: number, y: number, z: number] {
  const { origin, along, out } = face
  return [origin.x + along.x * x + out.x * lift, origin.y + z, origin.z + along.z * x + out.z * lift]
}

/** Whether a point lies on the face: between the wall's ends and from its bottom to its top, the edges included. */
export const onFace = (face: Face, { x, z }: Vec2): boolean =>
  x >= -EDGE_SLACK && x <= face.length + EDGE_SLACK && z >= face.bottom - EDGE_SLACK && z <= face.top + EDGE_SLACK

/** The point on the face's own grid: along from the wall's a end, up from its floor. */
export const snapOnFace = ({ x, z }: Vec2, step: number): Vec2 => ({ x: snapTo(x, step), z: snapTo(z, step) })
