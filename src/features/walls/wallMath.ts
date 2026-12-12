// Directions, sides and measures of a wall. Paint and openings use these too.
// Every `along` and `offset` is metres along the wall's arc from a.
import { distance } from '../../core/geometry'
import type { Id, OpeningSpec, Side, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, closestAlong, leftNormalAt, pointAt, polyline, sampleCount, tangentAt } from './arc'

export interface WallHit {
  wallId: Id
  /** arc length from a to the point of the wall closest to the hit, within [0, length] */
  along: number
  /** hit height */
  y: number
  /** 'left' when the hit lies on the wallLeftNormalAt(along) side */
  side: Side
  /** where the pointer hit, on the x/z plane */
  point: Vec2
}

/** how far a curve may bow away from the flat chord of an opening before the frame no longer sits in it */
const MAX_OPENING_BOW = 0.05

/** The arc length from a to b. */
export const wallLength = (wall: Wall): number => arcLength(wall)

/** Unit vector a→b along the chord; zero for a zero-length wall. */
export function wallDirection({ a, b }: Wall): Vec2 {
  const length = distance(a, b) || 1
  return { x: (b.x - a.x) / length + 0, z: (b.z - a.z) / length + 0 }
}

/** Unit vector out of the chord's "left" side: normalize(b.z - a.z, -(b.x - a.x)). */
export function wallLeftNormal(wall: Wall): Vec2 {
  const { x, z } = wallDirection(wall)
  // "+ 0" turns -0 into 0.
  return { x: z + 0, z: -x + 0 }
}

/** rotation.y that lays a mesh's local +x along the chord, so local -z faces left. */
export function wallRotationY(wall: Wall): number {
  const { x, z } = wallDirection(wall)
  return Math.atan2(-z, x)
}

/** Metres along the wall to its point closest to p, within [0, length]. */
export const wallClosestAlong = (wall: Wall, p: Vec2): number => closestAlong(wall, p)

/** The point on the wall's centre line `along` metres from a. */
export const wallPointAt = (wall: Wall, along: number): Vec2 => pointAt(wall, along)

/** Unit tangent there, in the a→b sense. */
export const wallTangentAt = (wall: Wall, along: number): Vec2 => tangentAt(wall, along)

/** Unit vector out of the wall's left side there. */
export const wallLeftNormalAt = (wall: Wall, along: number): Vec2 => leftNormalAt(wall, along)

/** Halfway along the wall, on the arc. */
export const wallMidpoint = (wall: Wall): Vec2 => pointAt(wall, arcLength(wall) / 2)

/** a..b as the sampled segments a curve is drawn with; two points for a straight wall. */
export const wallPolyline = (wall: Wall): Vec2[] => polyline(wall)

/**
 * Whether an opening is drawn bent along a curved wall rather than as a flat chord. v16: every fill is (SPEC v16
 * rule 7); doors and bare holes were flat chords before.
 */
export function bendsWithWall(opening: Pick<OpeningSpec, 'fill'>): boolean {
  void opening
  return true
}

/**
 * Metres along the wall at which a piece from `from` to `to` is sampled on a curve, ends included:
 * the wall's own stations, so a bent frame and the wall around it share their seams. Two points on a straight wall.
 */
export function alongStations(wall: Wall, from: number, to: number): number[] {
  if (!arcOf(wall)) return [from, to]
  const count = sampleCount(wall)
  const length = arcLength(wall)
  const inner = Array.from({ length: count - 1 }, (_, i) => (length * (i + 1)) / count)
  // The same slack as the wall pieces, so a station that lands on an end is not repeated.
  return [from, ...inner.filter((s) => s > from + 1e-6 && s < to - 1e-6), to]
}

/** Whether a flat door or window of this width can sit on the wall: the arc must bow at most 5 cm from its chord. */
export function flatOpeningFits(wall: Wall, _offset: number, width: number): boolean {
  const arc = arcOf(wall)
  // The same everywhere along a circle, so the offset does not matter.
  if (!arc) return true
  const halfAngle = Math.min(Math.PI, width / (2 * arc.radius))
  return arc.radius * (1 - Math.cos(halfAngle)) <= MAX_OPENING_BOW
}

/**
 * Where to put a flat opening: the middle of the chord between the arc points at
 * offset ± width/2, and the rotation.y that lays local +x along that chord.
 */
export function openingPlacement(wall: Wall, offset: number, width: number): { center: Vec2; rotationY: number } {
  if (!arcOf(wall)) return { center: pointAt(wall, offset), rotationY: wallRotationY(wall) }
  const from = pointAt(wall, offset - width / 2)
  const to = pointAt(wall, offset + width / 2)
  return {
    center: { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 },
    rotationY: Math.atan2(from.z - to.z, to.x - from.x),
  }
}

export function wallHit(wall: Wall, hit: { x: number; y: number; z: number }): WallHit {
  const along = closestAlong(wall, hit)
  const on = pointAt(wall, along)
  const left = leftNormalAt(wall, along)
  return {
    wallId: wall.id,
    along,
    y: hit.y,
    side: (hit.x - on.x) * left.x + (hit.z - on.z) * left.z > 0 ? 'left' : 'right',
    point: { x: hit.x, z: hit.z },
  }
}
