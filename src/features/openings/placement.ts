// Where an opening may sit on a wall. Pure, so the placement tool, the drag and the tests agree.
import type { Ray } from 'three'
import { Plane, Vector3 } from 'three'
import {
  DOOR_MAX_HEIGHT,
  DOOR_MIN_HEIGHT,
  GROUND_LEVEL_ID,
  OPENING_MIN_SIZE,
  OPENING_SNAP_STEP,
  ROUND_MAX,
  ROUND_MIN,
} from '../../core/constants'
import { levelHeight } from '../../core/levels'
import type { HouseDoc, Id, Opening, OpeningFill, OpeningPreset, OpeningSpec, Vec2, Wall } from '../../core/types'
import { distance } from '../../core/geometry'
import { openingShape } from '../../core/openingShape'
import { openingPlacement, wallClosestAlong, wallLength, wallPointAt } from '../walls'
import { openingTopFor, shownMetres } from './limit'
import { placeProblem, topLimitOf } from './stand'
import { frameDepth } from './openingModel'
import { standingOf } from './runs'

/** Float noise allowed at the edges, so a size or span that lands exactly on a limit counts as inside. */
const EPSILON = 1e-9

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

/**
 * v44 (SPEC v44 rule 3d): the height an opening is cut off at, for hiddenByCut: its wall's cut, or none for one that
 * runs up through a floor while its wall is drawn whole (it reaches past its wall's top on purpose).
 */
export function openingCut(doc: HouseDoc, opening: Opening, cutHeight: number): number {
  const wall = doc.walls[opening.wallId]
  if (!wall || cutHeight < openingTopFor(doc, wall) - 1e-6) return cutHeight
  return standingOf(doc, opening).carriers.some((c) => c.storey > 0) ? Infinity : cutHeight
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

/**
 * The one rule for placing, resizing, dragging and card edits: the toast text
 * saying why this opening may not stand here, or null when it may. ignoreId is
 * the opening being changed, which must not block itself. v44 (SPEC v44 rule 3): read along its run and up through
 * floors, beside the other openings of every wall it crosses.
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
  const wall = doc.walls[wallId]
  // Without a wall only the size rules matter here, then the wall is gone.
  if (!wall) return sizeProblem(spec, levelHeight(doc, GROUND_LEVEL_ID), keptTop) ?? 'No wall there'
  const asked = askedOpening(doc, wallId, spec, offset, ignoreId)
  return sizeProblem(spec, topLimitOf(doc, asked), keptTop) ?? placeProblem(doc, asked, ignoreId)
}

/** The opening a placement, drag or edit asks for: the one being changed (its look kept) with this spec and place. */
export function askedOpening(doc: HouseDoc, wallId: Id, spec: OpeningSpec, offset: number, ignoreId?: Id): Opening {
  const own = ignoreId ? doc.openings[ignoreId] : undefined
  const base = own ?? { id: '', flip: false, frame: { kind: 'painted', color: '#ffffff' }, leaf: { kind: 'wood', color: '#b98a5e' } }
  return { ...base, ...spec, id: own?.id ?? '', wallId, offset } as Opening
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
