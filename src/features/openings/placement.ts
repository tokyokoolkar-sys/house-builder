// Where an opening may sit on a wall. Pure, so the placement tool, the drag and the tests agree.
import type { Ray } from 'three'
import { Plane, Vector3 } from 'three'
import { OPENING_END_MARGIN, OPENING_SIZES, OPENING_SNAP_STEP } from '../../core/constants'
import type { HouseDoc, Id, OpeningKind, Vec2, Wall } from '../../core/types'
import { wallDirection, wallLeftNormal, wallLength } from '../walls'

/** Float noise allowed at the edges, so a span that lands exactly on a limit counts as inside. */
const EPSILON = 1e-9

export const OPENING_LABELS: Record<OpeningKind, string> = {
  door: 'Door',
  doubleDoor: 'Double door',
  windowSmall: 'Small window',
  windowTall: 'Tall window',
}

/** Rounds to the snap step and keeps the centre on the wall. */
export function snapOffset(along: number, length: number): number {
  const snapped = Math.round(along / OPENING_SNAP_STEP) * OPENING_SNAP_STEP
  // "+ 0" turns -0 into 0.
  return Math.min(length, Math.max(0, snapped)) + 0
}

export interface Span {
  start: number
  end: number
}

/** The metres of wall an opening of this kind takes, centred on offset. */
export function spanOf(kind: OpeningKind, offset: number): Span {
  const half = OPENING_SIZES[kind].width / 2
  return { start: offset - half, end: offset + half }
}

/**
 * Inside the wall's end margins and clear of every other opening on the wall.
 * Touching spans are fine. ignoreId is the opening being moved, which must not
 * block itself.
 */
export function isValidPlacement(
  doc: HouseDoc,
  wallId: Id,
  kind: OpeningKind,
  offset: number,
  ignoreId?: Id,
): boolean {
  const wall = doc.walls[wallId]
  if (!wall) return false
  const span = spanOf(kind, offset)
  const length = wallLength(wall)
  if (span.start < OPENING_END_MARGIN - EPSILON || span.end > length - OPENING_END_MARGIN + EPSILON) return false

  for (const other of Object.values(doc.openings)) {
    if (other.wallId !== wallId || other.id === ignoreId) continue
    const taken = spanOf(other.kind, other.offset)
    if (span.start < taken.end - EPSILON && taken.start < span.end - EPSILON) return false
  }
  return true
}

/** rotation.y that lays a mesh's local +x along the wall. Same as the walls folder's wallRotationY, which is not exported. */
export function rotationOf(wall: Wall): number {
  const { x, z } = wallDirection(wall)
  return Math.atan2(-z, x)
}

/** Metres from wall.a to the point's projection on the wall's axis. Not clamped. */
export function alongOf(wall: Wall, point: Vec2): number {
  const direction = wallDirection(wall)
  return (point.x - wall.a.x) * direction.x + (point.z - wall.a.z) * direction.z
}

const plane = new Plane()
const hit = new Vector3()
const normal = new Vector3()
const origin = new Vector3()

/**
 * The offset under a pointer ray, on the wall's vertical plane (the face the
 * wall is drawn on, through wall.a). Null when the ray runs parallel to it.
 */
export function offsetUnderRay(wall: Wall, ray: Ray): number | null {
  const left = wallLeftNormal(wall)
  normal.set(left.x, 0, left.z)
  origin.set(wall.a.x, 0, wall.a.z)
  plane.setFromNormalAndCoplanarPoint(normal, origin)
  if (!ray.intersectPlane(plane, hit)) return null
  return snapOffset(alongOf(wall, { x: hit.x, z: hit.z }), wallLength(wall))
}
