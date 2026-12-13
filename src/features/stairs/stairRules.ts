// The stair rules that need no three.js: where a stair may stand, and what the tool and cards turn input into.
import { STAIR_CLIMB_MIN, STAIR_WIDTH_COMFORT, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { wallSides } from '../../core/wallFaces'
import { pointInPolygon, segmentsIntersect } from '../../core/geometry'
import { bottomOf, levelAbove, stairClimb, stairRise, wallsOnLevel } from '../../core/levels'
import { clampToLot, onLot, type HasLot } from '../../core/lot'
import { shapeStep, snapToGrid } from '../../core/snap'
import { stairFootprint, stairPlan } from '../../core/stairs'
import type { HouseDoc, Id, Stair, Vec2, Wall } from '../../core/types'
import { objectSnapAllowed } from '../snapping'
import { wallPolyline } from '../walls'
import { fitStair } from './fit'
import { reachesAbove, standingRise } from './landing'

export const STAIR_REFUSED = 'The stair would cross a wall or leave the lot'
export const STAIR_NARROW = 'Narrower than 0.9 m: fine for a loft, tight for a home'
/** v13 rule 18: a wall of the level above crossing the hole a stair cuts there. */
export const STAIR_UPSTAIRS_WALL = 'A wall upstairs stands over this stair'
/** v13: a stair whose bottom is at or above the floor it climbs to has no step to take. */
export const STAIR_NO_ROOM = 'No room to climb: the stair would start above the floor it reaches'
/** v14 rule 22: a stair never climbs past the floor of the level above. */
export const STAIR_ABOVE_FLOOR = "A stair can't go through the floor above"

/** The card's warning under Width, or null for a stair wide enough for a home. */
export const stairWidthWarning = (width: number): string | null => (width < STAIR_WIDTH_COMFORT - EPSILON ? STAIR_NARROW : null)

/** a wall may reach this far into the footprint, so one that only touches it does not count */
const TOUCH_SLACK = 0.01
const EPSILON = 1e-9

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** Metres between a segment and the area inside a polygon; 0 when they meet. v12: any outline, L-shaped or round. */
export function segmentToPolygon(a: Vec2, b: Vec2, polygon: readonly Vec2[]): number {
  if (pointInPolygon(a, polygon) || pointInPolygon(b, polygon)) return 0
  const edges = polygon.map((p, i): [Vec2, Vec2] => [p, polygon[(i + 1) % polygon.length]])
  if (edges.some(([p, q]) => segmentsIntersect(a, b, p, q))) return 0
  return Math.min(...edges.flatMap(([p, q]) => [distanceToSegment(a, p, q), distanceToSegment(b, p, q), distanceToSegment(p, a, b)]))
}

/** Whether a wall's body crosses a stair's outline: it reaches into the outline (an L's notch is free). */
function crossesOutline(wall: Wall, outline: Vec2[]): boolean {
  const line = wallPolyline(wall)
  const sides = wallSides(wall)
  // One that only touches the outline (within TOUCH_SLACK) does not count.
  return line.slice(1).some((b, i) => {
    // The face on the stair's side: a wall whose body lies all on the other side of its line leaves this side free.
    const reach = onLeft(line[i], b, outline) ? sides.left : sides.right
    return segmentToPolygon(line[i], b, outline) + TOUCH_SLACK < reach - EPSILON
  })
}

/** Why this stair cannot stand where it is, or null when it can. Its own level's walls count, and v13 the walls of the level it reaches. */
export function stairProblem(doc: HouseDoc, stair: Stair): string | null {
  const rise = stairRise(doc, stair)
  if (rise < STAIR_CLIMB_MIN - EPSILON) return STAIR_NO_ROOM
  if (levelAbove(doc, stair.levelId) && rise > stairClimb(doc, stair.levelId) - bottomOf(stair) + EPSILON) return STAIR_ABOVE_FLOOR
  const footprint = stairFootprint(stair, rise)
  if (!footprint.every((p) => onLot(doc, p, EPSILON))) return 'off the lot'

  if (Object.values(doc.walls).some((wall) => wall.levelId === stair.levelId && crossesOutline(wall, footprint))) return 'crosses a wall'
  // The hole it cuts in the floor above must be clear of that level's walls (rule 18).
  const above = levelAbove(doc, stair.levelId)
  if (above && reachesAbove(doc, stair) && wallsOnLevel(doc, above.id).some((wall) => crossesOutline(wall, footprint))) return STAIR_UPSTAIRS_WALL
  return null
}

/** Whether the outline lies on the left of a → b (its centre does; a crossing outline is caught at distance 0). */
function onLeft(a: Vec2, b: Vec2, outline: Vec2[]): boolean {
  const c = outline.reduce((sum, p) => ({ x: sum.x + p.x / outline.length, z: sum.z + p.z / outline.length }), { x: 0, z: 0 })
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) < 0
}

/**
 * A stair standing at `at`, facing `dir` and `width` wide, fitted to the walls within `radius` (SPEC v11 Q11)
 * along its first flight: the new foot and width, or null when nothing is caught. Ctrl or the switch off: null, the
 * stair stays as it is. A spiral, which has no flight, is never fitted.
 */
export function fitAt(
  doc: HouseDoc,
  levelId: Id,
  at: Vec2,
  dir: Stair['dir'],
  width: number,
  radius: number,
  ctrlKey?: boolean,
  shape: Pick<Stair, 'kind' | 'turn' | 'split' | 'going'> = {},
): Pick<Stair, 'at' | 'width'> | null {
  if (!objectSnapAllowed({ ctrlKey })) return null
  // The first flight's length follows the stair's real rise, which a platform under its foot or head can change (v13).
  const first = stairPlan({ ...shape, width, going: shape.going }, standingRise(doc, { levelId, at, dir, width, ...shape })).flights[0]
  if (!first) return null
  return fitStair(doc, { levelId, at, dir, width }, (first.risers - 1) * first.going, radius)
}

/** Where a pointer puts a stair's foot: the points grid, on the lot. */
export const snapStairFoot = (lot: HasLot, point: Vec2): Vec2 => clampToLot(lot, snapToGrid(point, shapeStep()))

/** The 90 degree direction nearest to foot→point; the x axis wins a tie, and `last` stays while the two coincide. */
export function dirToward(foot: Vec2, point: Vec2, last: Stair['dir']): Stair['dir'] {
  const x = point.x - foot.x
  const z = point.z - foot.z
  if (x === 0 && z === 0) return last
  if (Math.abs(x) >= Math.abs(z)) return x > 0 ? 0 : 2
  return z > 0 ? 1 : 3
}

/** One card step up (+1) or down (-1); a step past a limit stays on the limit. */
export function stepStairWidth(width: number, direction: 1 | -1): number {
  // toFixed drops the float noise stepping leaves behind, so 1 + 0.05 compares equal to 1.05.
  const stepped = Number((Math.round(width / STAIR_WIDTH_STEP + direction) * STAIR_WIDTH_STEP).toFixed(6))
  return Math.min(STAIR_WIDTH_MAX, Math.max(STAIR_WIDTH_MIN, stepped))
}
