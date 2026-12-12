// Where an opening may sit on a wall. Pure, so the placement tool, the drag and the tests agree.
import type { Ray } from 'three'
import { Plane, Vector3 } from 'three'
import {
  DOOR_MAX_HEIGHT,
  DOOR_MIN_HEIGHT,
  GROUND_LEVEL_ID,
  OPENING_END_MARGIN,
  OPENING_MIN_SIZE,
  OPENING_SNAP_STEP,
  ROUND_MAX,
  ROUND_MIN,
} from '../../core/constants'
import { levelHeight } from '../../core/levels'
import type { HouseDoc, Id, Opening, OpeningFill, OpeningPreset, OpeningSpec, Vec2, Wall } from '../../core/types'
import { distance } from '../../core/geometry'
import { openingShape } from '../../core/openingShape'
import { cornerEndAt, endsAtCorners } from './corner'
import { openingPlacement, wallClosestAlong, wallLength, wallPointAt } from '../walls'
import { openingTopOver, shownMetres } from './limit'
import { frameDepth } from './openingModel'

/** Float noise allowed at the edges, so a size or span that lands exactly on a limit counts as inside. */
const EPSILON = 1e-9

/** v16: how far an opening may stand past a corner end and still end there (SPEC v16 rule 9: 1 mm) */
const CORNER_SLACK = 0.001

/** v16: the toast when a door fill turns a round opening into a rectangle, or a door is asked to be round */
export const DOORS_ARE_RECT_OR_ARCH = 'Doors are rect or arch'

/** the narrowest each door fill may be, metres */
export const DOOR_MIN_WIDTH = { door: 0.6, doubleDoor: 1 }

export const OPENING_LABELS: Record<OpeningPreset, string> = {
  door: 'Door',
  doubleDoor: 'Double door',
  windowSmall: 'Small window',
  windowTall: 'Tall window',
  glassWall: 'Glass wall',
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
 * True when the wall is drawn too low to show the whole opening. Flush with the top still shows,
 * even when sill + height comes out a float's breadth above it.
 */
export function hiddenByCut({ sill, height }: Pick<OpeningSpec, 'sill' | 'height'>, cutHeight: number): boolean {
  return sill + height > cutHeight + 1e-6
}

/** Why a hole of this size cannot be cut in any wall, or null when it can. `topLimit` is the highest the hole's top may reach. */
export function sizeProblem(spec: OpeningSpec, topLimit: number, keptTop = 0): string | null {
  const { width, height, sill, fill } = spec
  const isDoor = fill === 'door' || fill === 'doubleDoor'
  if (openingShape(spec) === 'round') {
    // v16: one diameter, and never a door (SPEC v16 rules 2, 5).
    if (isDoor) return DOORS_ARE_RECT_OR_ARCH
    if (width < ROUND_MIN - EPSILON || width > ROUND_MAX + EPSILON) return `Round openings are ${ROUND_MIN * 100} cm to ${ROUND_MAX} m across`
  } else {
    if (width < OPENING_MIN_SIZE - EPSILON) return `At least ${OPENING_MIN_SIZE * 100} cm wide`
    if (height < OPENING_MIN_SIZE - EPSILON) return `At least ${OPENING_MIN_SIZE * 100} cm tall`
  }
  if (isDoor) {
    if (Math.abs(sill) > EPSILON) return 'Doors stand on the floor'
    if (height < DOOR_MIN_HEIGHT - EPSILON || height > DOOR_MAX_HEIGHT + EPSILON) {
      return `Doors are ${DOOR_MIN_HEIGHT} to ${DOOR_MAX_HEIGHT} m tall`
    }
    if (width < DOOR_MIN_WIDTH[fill] - EPSILON) {
      return fill === 'door' ? 'A door is at least 60 cm wide' : 'A double door is at least 1 m wide'
    }
  }
  if (sill < -EPSILON) return "Can't go below the floor"
  if (sill + height > Math.max(topLimit, keptTop) + EPSILON) return `Too tall: the top may reach ${shownMetres(topLimit)} m here`
  return null
}

/** Why this wall cannot take a hole this wide at this offset, or null when it can. */
function spanProblem(doc: HouseDoc, wallId: Id, spec: Pick<OpeningSpec, 'width' | 'fill' | 'shape'>, offset: number, ignoreId?: Id): string | null {
  const wall = doc.walls[wallId]
  if (!wall) return 'No wall there'
  const span = spanOf(spec.width, offset)
  const length = wallLength(wall)
  // v16: rect glass or a bare hole may run right up to a corner end (SPEC v16 rule 11), to the millimetre.
  const margin = (end: 0 | 1) => (endsAtCorners(spec) && cornerEndAt(doc, wallId, end) ? -CORNER_SLACK : OPENING_END_MARGIN)
  if (span.start < margin(0) - EPSILON || span.end > length - margin(1) + EPSILON) {
    return 'Too close to the wall end'
  }
  // v16: every fill bends with a curve (SPEC v16 rule 7), so no curve is too tight for an opening.

  // Touching spans are fine.
  for (const other of Object.values(doc.openings)) {
    if (other.wallId !== wallId || other.id === ignoreId) continue
    const taken = spanOf(other.width, other.offset)
    if (span.start < taken.end - EPSILON && taken.start < span.end - EPSILON) return 'Overlaps another opening'
  }
  return null
}

/**
 * The one rule for placing, resizing, dragging and card edits: the toast text
 * saying why this opening may not stand here, or null when it may. ignoreId is
 * the opening being changed, which must not block itself.
 */
export function specProblem(
  doc: HouseDoc,
  wallId: Id,
  spec: OpeningSpec,
  offset: number,
  ignoreId?: Id,
  /** a top that may stand even above the limit: an opening already past it may be edited without rising */
  keptTop = 0,
): string | null {
  // The top limit is the wall's own top (limit.ts).
  const wall = doc.walls[wallId]
  // Without a wall only the size rules matter here; spanProblem says the wall is gone.
  // v15: an "up to roof" wall's top is the roof's underside over the opening's width (SPEC v15 rule 18).
  const { start, end } = spanOf(spec.width, offset)
  const topLimit = wall ? openingTopOver(doc, wall, start, end) : levelHeight(doc, GROUND_LEVEL_ID)
  return sizeProblem(spec, topLimit, keptTop) ?? spanProblem(doc, wallId, spec, offset, ignoreId)
}

/**
 * How deep the ghost box is drawn. On a curve the box sits on the opening's chord,
 * while the wall bows away from it by up to the bow at the middle; deepening the
 * box by twice that bow keeps both wall faces inside it, so a ghost that does not
 * fit still shows on both sides instead of hiding in the wall. A bent opening follows the arc, so it has no bow.
 */
export function ghostDepth(wall: Wall, offset: number, width: number, bends = false, opening: Pick<Opening, 'depth'> = {}): number {
  const depth = frameDepth(wall, opening)
  if (bends) return depth
  const bow = distance(openingPlacement(wall, offset, width).center, wallPointAt(wall, offset))
  return depth + 2 * bow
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
