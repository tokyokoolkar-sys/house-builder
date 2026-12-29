// The edit-mode rings of a selected shape (SPEC v10 Q12): yaw, pitch and roll, each a ring round the posed shape
// lying across the axis its angle turns about, and the turn a drag along one asks for. Pure.
import { Vector3 } from 'three'
import type { FreeShape, HouseDoc } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { isFlat, isLaid, laidMiddle, placeAbout } from './flat'
import { shapeLocalBounds, shapePlace, shapePose } from './geometry'

/** The three angles of a shape's turn, each with its own ring. */
export type TurnAxis = 'yaw' | 'pitch' | 'roll'

/** how far outside the shape's box the rings lie, as the group's ring lies outside its footprint */
export const RING_MARGIN = 0.4

export interface ShapeRing {
  axis: TurnAxis
  /** the middle of the posed shape */
  centre: Point3
  /** the unit axis it turns about: a turn by +a is right-handed about it, and adds a to the angle */
  normal: Point3
  radius: number
}

/**
 * A free shape turns all three ways. On a wall the yaw is the wall's, so a box keeps pitch and roll, and a prism none.
 * v50: one on a floor or a roof turns about what stands out of that only (on a slope that is its roll); a prism lying flat
 * on neither pitches too (its roll turns it about its upright as well, so it has no ring). One that was let go of standing
 * upright on a slope turns about its upright, which leaves it so.
 */
export function ringAxes(shape: FreeShape): TurnAxis[] {
  if (shape.host) return [isFlat(shape) ? 'yaw' : 'roll']
  if (shape.lean === 'upright') return ['yaw']
  if (isFlat(shape)) return ['yaw', 'pitch']
  if (!shape.attach) return ['yaw', 'pitch', 'roll']
  return shape.kind === 'prism' ? [] : ['pitch', 'roll']
}

/** v57 (SPEC v57 rule 17): the one it turns by where it lies, on the ground or on a slope, which is there outside edit mode too. */
export const lyingAxis = (shape: FreeShape): TurnAxis => (shape.host && !isFlat(shape) ? 'roll' : 'yaw')

/** v57: whether any ring leans it over. */
export const leans = (shape: FreeShape): boolean => ringAxes(shape).some((axis) => axis !== lyingAxis(shape))

/**
 * Where each ring lies. The pose turns by yaw about up, then pitch about the yawed x, then roll about the yawed and
 * pitched z, all through the bottom centre: so changing one angle turns the shape about that angle's axis there.
 * The rings are drawn round the middle of the shape, with one radius, half its box's diagonal and a margin.
 */
export function shapeRings(doc: HouseDoc, shape: FreeShape): ShapeRing[] {
  const bounds = shapeLocalBounds(shape)
  const middle = bounds.getCenter(new Vector3()).applyMatrix4(shapePose(doc, shape))
  const radius = bounds.getSize(new Vector3()).length() / 2 + RING_MARGIN
  const { yaw } = shapePlace(doc, shape)
  const { pitch } = shape.rotation
  const normals: Record<TurnAxis, Point3> = {
    yaw: { x: 0, y: 1, z: 0 },
    pitch: { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) },
    roll: { x: Math.cos(pitch) * Math.sin(yaw), y: -Math.sin(pitch), z: Math.cos(pitch) * Math.cos(yaw) },
  }
  const centre = { x: middle.x, y: middle.y, z: middle.z }
  return ringAxes(shape).map((axis) => ({ axis, centre, normal: normals[axis], radius }))
}

const TURN = Math.PI * 2

/** An angle in (-π, π]; one already there comes back exactly as it was. */
export function wrapAngle(angle: number): number {
  const wrapped = angle - TURN * Math.round(angle / TURN)
  return (wrapped <= -Math.PI ? wrapped + TURN : wrapped) + 0
}

/** The shape turned by `angle` radians about one of its axes. v50: one lying flat turns about its middle, where its ring is. */
export function turnedShape(shape: FreeShape, axis: TurnAxis, angle: number): FreeShape {
  const turned = { ...shape, rotation: { ...shape.rotation, [axis]: wrapAngle(shape.rotation[axis] + angle) } }
  return axis !== 'pitch' && isLaid(shape) ? { ...turned, ...placeAbout(turned, laidMiddle(shape)) } : turned
}

/** Two unit vectors across the ring's axis, so that (u, v, normal) is right-handed: the ring is centre + r(cos t·u + sin t·v). */
export function ringBasis(normal: Point3): { u: Vector3; v: Vector3 } {
  const n = new Vector3(normal.x, normal.y, normal.z).normalize()
  const reference = Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
  const u = reference.addScaledVector(n, -reference.dot(n)).normalize()
  return { u, v: new Vector3().crossVectors(n, u) }
}

/** The point at angle t round the ring. */
export function ringPoint(ring: ShapeRing, basis: { u: Vector3; v: Vector3 }, t: number): Vector3 {
  return new Vector3(ring.centre.x, ring.centre.y, ring.centre.z)
    .addScaledVector(basis.u, ring.radius * Math.cos(t))
    .addScaledVector(basis.v, ring.radius * Math.sin(t))
}

/** The angle round the ring of a point in (or near) its plane; positive is right-handed about the ring's axis. */
export function angleOnRing(ring: ShapeRing, basis: { u: Vector3; v: Vector3 }, point: Point3): number {
  const from = new Vector3(point.x - ring.centre.x, point.y - ring.centre.y, point.z - ring.centre.z)
  return Math.atan2(from.dot(basis.v), from.dot(basis.u))
}
