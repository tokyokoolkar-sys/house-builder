// The stair rules that need no three.js: where a stair may stand, and what the tool and cards turn input into.
import { STAIR_CLIMB_MIN, STAIR_WIDTH_COMFORT, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { wallSides } from '../../core/wallFaces'
import { pointInPolygon, segmentsIntersect } from '../../core/geometry'
import { bottomOf, levelAbove, stairClimb, stairRise, wallsOnLevel, wallTop } from '../../core/levels'
import { clampToLot, lotHalf, onLot, type HasLot } from '../../core/lot'
import { shapeStep, snapToGrid } from '../../core/snap'
import { isBent, stairDirection, stairFootprint, stairKind, stairPlan } from '../../core/stairs'
import type { HouseDoc, Id, Stair, Vec2, Wall } from '../../core/types'
import { clipToRect } from '../furniture/clashes'
import { objectSnapAllowed } from '../snapping'
import { wallPolyline } from '../walls'
import { fitLandings, fitStair } from './fit'
import { reachesAbove, standingRise } from './landing'
import { ownProblem } from './stairFit'
import { areaOf, wallOverStair } from './stairPassage'
import { stairUndersides } from './stairGeometry'

export const STAIR_REFUSED = 'The stair would cross a wall or leave the lot'
export const STAIR_NARROW = 'Narrower than 0.9 m: fine for a loft, tight for a home'
/** v55 (SPEC v55 rule 24): these two and the others below are shown as they are, to who places, bends or moves the stair. */
export const STAIR_THROUGH_WALL = 'It would go through a wall'
/** v55 (SPEC v55 rule 7): the stair touches no wall, but one over it, or the top of a door it goes through, is too low for a walker. */
export const STAIR_LOW_WALL = 'No room to walk under the wall'
export const STAIR_OFF_LOT = 'It would leave the lot'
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

/** Whether the boxes round two sets of points come within `reach` of each other. */
function boxesMeet(some: readonly Vec2[], others: readonly Vec2[], reach: number): boolean {
  const apart = (axis: 'x' | 'z') => {
    let [least, most, from, to] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const p of some) [least, most] = [Math.min(least, p[axis]), Math.max(most, p[axis])]
    for (const p of others) [from, to] = [Math.min(from, p[axis]), Math.max(to, p[axis])]
    return least - to > reach || from - most > reach
  }
  return !apart('x') && !apart('z')
}

/** Whether a wall's body crosses a stair's outline: it reaches into the outline (an L's notch is free). Exported for tests. */
export function crossesOutline(wall: Wall, outline: Vec2[]): boolean {
  const line = wallPolyline(wall)
  const sides = wallSides(wall)
  // v55: every stair is asked on every commit (SPEC v55 rule 34), and most walls stand nowhere near it.
  if (!boxesMeet(line, outline, Math.max(sides.left, sides.right))) return false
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
  // v55 (SPEC v55 rule 7): its own shape before what stands round it. A stair from before v55 is not asked.
  const own = isBent(stair) ? ownProblem(stairPlan(stair, rise)) : null
  if (own) return own
  const footprint = stairFootprint(stair, rise)
  if (!footprint.every((p) => onLot(doc, p, EPSILON))) return STAIR_OFF_LOT

  // v55: a wall that crosses it stops nobody where a walker on the stair passes under it, or through a door in it.
  const over = (wall: Wall) => (crossesOutline(wall, footprint) ? wallOverStair(doc, stair, stairPlan(stair, rise), wall) : 'free')
  let low = false
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== stair.levelId) continue
    const is = over(wall)
    // v25 (V17): one may also stand under a flight or landing, where it is lower than the stair's underside.
    if (is === 'free' || underStair(doc, stair, rise, wall)) continue
    if (is === 'meets') return STAIR_THROUGH_WALL
    low = true
  }
  if (low) return STAIR_LOW_WALL
  // The hole it cuts in the floor above must be clear of that level's walls (v13 rule 18): one that stands on that floor keeps the
  // floor under it, however high it is over the steps; one that hangs over it is asked as those down here are.
  const above = levelAbove(doc, stair.levelId)
  const stands = (wall: Wall) => bottomOf(wall) <= EPSILON && crossesOutline(wall, footprint)
  if (above && reachesAbove(doc, stair) && wallsOnLevel(doc, above.id).some((wall) => stands(wall) || over(wall) !== 'free')) return STAIR_UPSTAIRS_WALL
  return null
}

/** A wall's body as one quad per piece of its drawn line, turned into the stair's frame (x = f, z = s). */
export function bodyInFrame(wall: Wall, stair: Pick<Stair, 'at' | 'dir'>): Vec2[][] {
  const line = wallPolyline(wall)
  const sides = wallSides(wall)
  const along = stairDirection(stair.dir)
  const toFrame = (p: Vec2): Vec2 => {
    const [dx, dz] = [p.x - stair.at.x, p.z - stair.at.z]
    // s is to the right of the climb: (-along.z, along.x), as stairPoint turns it.
    return { x: dx * along.x + dz * along.z, z: -dx * along.z + dz * along.x }
  }
  return line.slice(1).flatMap((b, i) => {
    const a = line[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < EPSILON) return []
    // The left normal of a → b, as leftNormalAt gives it.
    const n = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
    const side = (p: Vec2, d: number) => ({ x: p.x + n.x * d, z: p.z + n.z * d })
    return [[side(a, sides.left), side(b, sides.left), side(b, -sides.right), side(a, -sides.right)].map(toFrame)]
  })
}

/**
 * v25 (SPEC V17): whether a wall that reaches into the stair's outline stands wholly under it, with headroom: for each
 * flight or landing whose full box its body overlaps at all (more than 1e-6 m²), its top is no higher than the underside
 * at every corner of the overlap (the underside rises along a flight and is flat under a landing, so the corners are
 * enough). A wall that crossesOutline flags but that overlaps no part is not under the stair, and is refused as before
 * v25; one that only touches the outline never gets here. Never under a spiral, and never a wall that rises to the roof.
 */
function underStair(doc: HouseDoc, stair: Stair, rise: number, wall: Wall): boolean {
  if (stairKind(stair) === 'spiral' || wall.toRoof) return false
  const top = wallTop(doc, wall)
  const bottom = bottomOf(stair)
  const quads = bodyInFrame(wall, stair)
  let under = false
  const clear = stairUndersides(stairPlan(stair, rise)).every(({ ring, height }) => {
    const fs = ring.map((p) => p.f)
    const ss = ring.map((p) => p.s)
    const box = { x0: Math.min(...fs), x1: Math.max(...fs), z0: Math.min(...ss), z1: Math.max(...ss) }
    return quads.every((quad) => {
      const overlap = clipToRect(quad, box)
      if (overlap.length < 3 || areaOf(overlap) <= 1e-6) return true
      under = true
      return overlap.every((p) => top <= bottom + height({ f: p.x, s: p.z }) + 1e-6)
    })
  })
  return under && clear
}

/** Whether the outline lies on the left of a → b (its centre does; a crossing outline is caught at distance 0). */
function onLeft(a: Vec2, b: Vec2, outline: Vec2[]): boolean {
  const c = outline.reduce((sum, p) => ({ x: sum.x + p.x / outline.length, z: sum.z + p.z / outline.length }), { x: 0, z: 0 })
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) < 0
}

/**
 * A stair standing at `at`, facing `dir` and `width` wide, fitted to the walls within `radius` (SPEC v11 Q11)
 * along its first flight, v55 and its landings and last flight: the new foot and width, or null when nothing is caught.
 * Ctrl or the switch off: null, the stair stays as it is. A spiral, which has no flight, is never fitted.
 */
export function fitAt(
  doc: HouseDoc,
  levelId: Id,
  at: Vec2,
  dir: Stair['dir'],
  width: number,
  radius: number,
  ctrlKey?: boolean,
  shape: Pick<Stair, 'kind' | 'turn' | 'split' | 'bends' | 'going'> = {},
): Pick<Stair, 'at' | 'width'> | null {
  if (!objectSnapAllowed({ ctrlKey })) return null
  // The first flight's length follows the stair's real rise, which a platform under its foot or head can change (v13).
  const planned = (wide: number) => stairPlan({ ...shape, width: wide, going: shape.going }, standingRise(doc, { levelId, at, dir, width: wide, ...shape }))
  const plan = planned(width)
  const first = plan.flights[0]
  if (!first) return null
  const beside = fitStair(doc, { levelId, at, dir, width }, (first.risers - 1) * first.going, radius)
  if (plan.landings.length === 0) return beside
  // v55 (SPEC v55 rule 33): then its landings and its last flight, in the width the first flight took.
  const now = beside ?? { at, width }
  const moved = fitLandings(doc, { levelId, at: now.at, dir }, now.width === width ? plan : planned(now.width), radius, beside !== null)
  return moved ? { ...now, at: moved } : beside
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

/** v55 (SPEC v55 rule 21): a new stair climbs along a wall no further off than this, metres */
const WALL_REACH = 1.5
/** two ways with this much the same room have as much */
const SAME_ROOM = 0.05

/**
 * v55 (SPEC v55 rule 21): the way a new stair climbs from `foot`: along the nearest wall within WALL_REACH, towards the side
 * with more room before a wall or the lot's edge; `last` with no wall near, and between two ways with the same room.
 */
export function wayAlongWall(doc: HouseDoc, levelId: Id, foot: Vec2, last: Stair['dir']): Stair['dir'] {
  const lines = wallsOnLevel(doc, levelId).flatMap((wall) => {
    const line = wallPolyline(wall)
    const { left, right } = wallSides(wall)
    return line.slice(1).map((b, i): { a: Vec2; b: Vec2; off: number } => {
      const a = line[i]
      const onItsLeft = (b.x - a.x) * (foot.z - a.z) - (b.z - a.z) * (foot.x - a.x) < 0
      return { a, b, off: Math.max(0, distanceToSegment(foot, a, b) - (onItsLeft ? left : right)) }
    })
  })
  const near = lines.filter(({ off }) => off <= WALL_REACH + EPSILON).sort((p, q) => p.off - q.off)[0]
  if (!near) return last
  const half = lotHalf(doc)
  /** how far one can go from the foot this way */
  const room = (dir: Stair['dir']): number => {
    const along = stairDirection(dir)
    const edge = along.x ? half.x - foot.x * along.x : half.z - foot.z * along.z
    return lines.reduce((least, { a, b }) => {
      const across = (p: Vec2) => (p.z - foot.z) * along.x - (p.x - foot.x) * along.z
      const ahead = (p: Vec2) => (p.x - foot.x) * along.x + (p.z - foot.z) * along.z
      const [p, q] = [across(a), across(b)]
      if (p * q > 0 || p === q) return least
      const at = ahead(a) + ((ahead(b) - ahead(a)) * p) / (p - q)
      return at > 0 ? Math.min(least, at) : least
    }, edge)
  }
  const ways: Stair['dir'][] = Math.abs(near.b.x - near.a.x) >= Math.abs(near.b.z - near.a.z) ? [0, 2] : [1, 3]
  const [one, other] = ways.map(room)
  if (Math.abs(one - other) <= SAME_ROOM && ways.includes(last)) return last
  return one >= other ? ways[0] : ways[1]
}

/** One card step up (+1) or down (-1); a step past a limit stays on the limit. */
export function stepStairWidth(width: number, direction: 1 | -1): number {
  // toFixed drops the float noise stepping leaves behind, so 1 + 0.05 compares equal to 1.05.
  const stepped = Number((Math.round(width / STAIR_WIDTH_STEP + direction) * STAIR_WIDTH_STEP).toFixed(6))
  return Math.min(STAIR_WIDTH_MAX, Math.max(STAIR_WIDTH_MIN, stepped))
}
