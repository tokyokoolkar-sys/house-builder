// Where an opening may sit on a wall. Pure, so the placement tool, the drag and the tests agree.
import type { Ray } from 'three'
import { Plane, Vector3 } from 'three'
import { OPENING_END_MARGIN, OPENING_SNAP_STEP } from '../../core/constants'
import type { HouseDoc, Id, OpeningFill, OpeningPreset, OpeningSpec, Vec2, Wall } from '../../core/types'
import { distance } from '../../core/geometry'
import { flatOpeningFits, openingPlacement, wallClosestAlong, wallLength, wallPointAt } from '../walls'
import { FRAME_DEPTH } from './openingModel'

/** Float noise allowed at the edges, so a span that lands exactly on a limit counts as inside. */
const EPSILON = 1e-9

export const OPENING_LABELS: Record<OpeningPreset, string> = {
  door: 'Door',
  doubleDoor: 'Double door',
  windowSmall: 'Small window',
  windowTall: 'Tall window',
}

/** Names an opening by what fills it, for undo labels. */
export const FILL_LABELS: Record<OpeningFill, string> = {
  none: 'Hole',
  door: 'Door',
  doubleDoor: 'Double door',
  glass: 'Window',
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

/** The metres of wall an opening this wide takes, centred on offset. */
export function spanOf(width: number, offset: number): Span {
  const half = width / 2
  return { start: offset - half, end: offset + half }
}

/**
 * Inside the wall's end margins, clear of every other opening on the wall, and
 * flat enough across the arc. Touching spans are fine. ignoreId is the opening
 * being moved, which must not block itself.
 */
export function isValidPlacement(
  doc: HouseDoc,
  wallId: Id,
  width: number,
  offset: number,
  ignoreId?: Id,
): boolean {
  const wall = doc.walls[wallId]
  if (!wall) return false
  const span = spanOf(width, offset)
  const length = wallLength(wall)
  if (span.start < OPENING_END_MARGIN - EPSILON || span.end > length - OPENING_END_MARGIN + EPSILON) return false
  if (!flatOpeningFits(wall, offset, width)) return false

  for (const other of Object.values(doc.openings)) {
    if (other.wallId !== wallId || other.id === ignoreId) continue
    const taken = spanOf(other.width, other.offset)
    if (span.start < taken.end - EPSILON && taken.start < span.end - EPSILON) return false
  }
  return true
}

/**
 * How deep the ghost box is drawn. On a curve the box sits on the opening's chord,
 * while the wall bows away from it by up to the bow at the middle; deepening the
 * box by twice that bow keeps both wall faces inside it, so a ghost that does not
 * fit still shows on both sides instead of hiding in the wall.
 */
export function ghostDepth(wall: Wall, offset: number, width: number): number {
  const bow = distance(openingPlacement(wall, offset, width).center, wallPointAt(wall, offset))
  return FRAME_DEPTH + 2 * bow
}

/** Height of an opening's centre: where a drag reads the pointer. */
export function centreHeight({ height, sill }: Pick<OpeningSpec, 'height' | 'sill'>): number {
  return sill + height / 2
}

/** The snapped offset nearest a point, measured along the arc. Takes the point, not the ray, so a curved wall is testable. */
export function offsetAtPoint(wall: Wall, point: Vec2): number {
  return snapOffset(wallClosestAlong(wall, point), wallLength(wall))
}

const UP = new Vector3(0, 1, 0)
const plane = new Plane()
const hit = new Vector3()

/**
 * The offset under a pointer ray, read where the ray crosses the horizontal
 * plane at the opening's centre height. Null when the ray misses that plane.
 */
export function offsetUnderRay(wall: Wall, ray: Ray, height: number): number | null {
  // A plane's constant is minus its height along the normal.
  plane.set(UP, -height)
  if (!ray.intersectPlane(plane, hit)) return null
  return offsetAtPoint(wall, { x: hit.x, z: hit.z })
}
