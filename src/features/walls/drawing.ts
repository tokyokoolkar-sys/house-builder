// What a drag with the wall or room tool means, before it touches the doc.
import { distance } from '../../core/geometry'
import { clampToLot, lotHalf, onLot as onTheLot, type HasLot } from '../../core/lot'
import { movedBy, snapToGrid, wallStep } from '../../core/snap'
import { listOf, refusedText, type Ids } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import type { Segment } from './graph'
import { bowUnder, bulgeUnder } from './bend'
import { formatMetres } from './label'
import { cornerAlong, pointAlong, shortenToLot, type TypedSize } from '../sizes/typedSize'
import { samePoint } from './planar'
import { smoothestBend, smoothWall, snapBend, wallSmoothBends } from './smooth'
import { arcLength, arcOf, closestAlong, pointAt, tangentAt, tangentBulge } from './arc'

export type DrawKind = 'wall' | 'room'

export const snapPoint = (lot: HasLot, p: Vec2): Vec2 => clampToLot(lot, snapToGrid(p, wallStep()))

/** The wall grid, the fallback of every wall-tool snap when no object is caught (SPEC v11 rule 1). */
export const wallGrid = (p: Vec2): Vec2 => snapToGrid(p, wallStep())

/** An object-snap catch: where the point lands, and whether it lands exactly (a point or a crossing), not sliding along a line. */
export interface Catch {
  at: Vec2
  exact: boolean
}

/** Whole grid steps from `from` towards `direction` that stay on the lot, `half` its half-size on this axis. */
const stepsInLot = (half: number, from: number, direction: number) =>
  direction === 0 ? Infinity : Math.floor((half - from * direction) / wallStep() + 1e-9)

/** The grid point on the nearest of the eight 45° rays from `start`, judged on the raw pointer. */
function endOnRay(lot: HasLot, start: Vec2, pointer: Vec2): Vec2 {
  const half = lotHalf(lot)
  const dx = pointer.x - start.x
  const dz = pointer.z - start.z
  const angle = (Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) * Math.PI) / 4
  // One grid step along the ray: (1, 0), (1, 1) and so on.
  const sx = Math.round(Math.cos(angle)) + 0
  const sz = Math.round(Math.sin(angle)) + 0
  const step = wallStep()
  const nearest = Math.round((dx * sx + dz * sz) / ((sx * sx + sz * sz) * step))
  const steps = Math.max(0, Math.min(nearest, stepsInLot(half.x, start.x, sx), stepsInLot(half.z, start.z, sz)))
  return { x: movedBy(start.x, sx * steps * step), z: movedBy(start.z, sz * steps * step) }
}

/**
 * Where a drag from `start` (already snapped) ends with the pointer at `pointer`.
 * `free` (Shift) lets a wall end on any grid point. A catch by object snapping (`caught`, null when none)
 * is where a room or a free wall ends; a wall on its 45° ray takes an exact catch off the ray, and otherwise
 * keeps the ray lock.
 */
export function dragEnd(lot: HasLot, kind: DrawKind, start: Vec2, pointer: Vec2, free = false, caught: Catch | null = null, turn = 0): Vec2 {
  if (kind === 'room' && !isQuarter(turn)) return turnedEnd(lot, start, pointer, turn)
  if (kind === 'room' || free) return caught ? caught.at : snapPoint(lot, pointer)
  return caught?.exact ? caught.at : endOnRay(lot, start, pointer)
}

export function wallSegments(start: Vec2, end: Vec2): Segment[] {
  return samePoint(start, end) ? [] : [[start, end]]
}

/** The four sides, always in the same winding, so "left" faces the same way in every room. */
export function roomSegments(start: Vec2, end: Vec2): Segment[] {
  const [x1, x2] = [Math.min(start.x, end.x), Math.max(start.x, end.x)]
  const [z1, z2] = [Math.min(start.z, end.z), Math.max(start.z, end.z)]
  if (x1 === x2 || z1 === z2) return []
  const corners = [
    { x: x1, z: z1 },
    { x: x2, z: z1 },
    { x: x2, z: z2 },
    { x: x1, z: z2 },
  ]
  return corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]])
}

export const segmentsFor = (kind: DrawKind, start: Vec2, end: Vec2): Segment[] =>
  (kind === 'wall' ? wallSegments : roomSegments)(start, end)

/** Degrees: how far from a whole quarter a turn may be and still count as one. */
const QUARTER_TOLERANCE = 1e-6

/** Whether a turn is a whole number of quarters: such a room is the axis-aligned one drawn since v1 (SPEC v19 rule 1). */
const isQuarter = (turn: number): boolean => {
  // Float noise (89.9999999 for a house turned 90°) still counts as a quarter: within 1e-6° of a multiple of 90.
  const remainder = ((turn % 90) + 90) % 90
  return Math.min(remainder, 90 - remainder) < QUARTER_TOLERANCE
}

const dot = (p: Vec2, q: Vec2): number => p.x * q.x + p.z * q.z

/** The two sides of a room turned `turn` degrees (SPEC v19 rule 1): u along its first side, v a quarter turn on from it. */
export function turnedAxes(turn: number): { u: Vec2; v: Vec2 } {
  const radians = (turn * Math.PI) / 180
  return { u: { x: Math.cos(radians), z: Math.sin(radians) }, v: { x: -Math.sin(radians), z: Math.cos(radians) } }
}

/** The point `a` metres along u and `b` along v from `from`. */
const offsetAlong = (from: Vec2, u: Vec2, a: number, v: Vec2, b: number): Vec2 => ({
  x: from.x + u.x * a + v.x * b,
  z: from.z + u.z * a + v.z * b,
})


/** The largest t in [0, 1] with fits(t): fits(0) holds, and a shorter side fits wherever a longer one does. */
function largestFit(fits: (t: number) => boolean): number {
  if (fits(1)) return 1
  let low = 0
  let high = 1
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2
    if (fits(mid)) low = mid
    else high = mid
  }
  return low
}

/**
 * A turned room's sides, shortened along their own axes until all four corners are on the lot (SPEC v19 rule 1).
 * The press corner is on the lot already; a side is cut, never bent. A side along v shrinks first when it is
 * too long even with no side along u, since then no side along u could fit.
 */
export function fitSides(lot: HasLot, start: Vec2, u: Vec2, v: Vec2, p: number, q: number): { p: number; q: number } {
  const fits = (a: number, b: number): boolean =>
    [offsetAlong(start, u, 0, v, 0), offsetAlong(start, u, a, v, 0), offsetAlong(start, u, a, v, b), offsetAlong(start, u, 0, v, b)].every((corner) =>
      onTheLot(lot, corner, 1e-9),
    )
  const q0 = fits(0, q) ? q : q * largestFit((t) => fits(0, q * t))
  const p1 = p * largestFit((t) => fits(p * t, q0))
  return { p: p1, q: q0 * largestFit((t) => fits(p1, q0 * t)) }
}

/** A grid step's multiple, rounded to the nanometre as snapToGrid rounds (so 0.1 m steps give 0.3, not 0.30000000000000004). */
const snapStep = (value: number, step: number): number => Math.round(Math.round(value / step) * step * 1e9) / 1e9 + 0

/**
 * The far corner of a turned room dragged to `pointer` (SPEC v19 rule 1): each side along u and v runs to the grid
 * step nearest the pointer's projection, then the sides are fitted to the lot.
 */
export function turnedEnd(lot: HasLot, start: Vec2, pointer: Vec2, turn: number): Vec2 {
  const { u, v } = turnedAxes(turn)
  const d = { x: pointer.x - start.x, z: pointer.z - start.z }
  const step = wallStep()
  const fit = fitSides(lot, start, u, v, snapStep(dot(d, u), step), snapStep(dot(d, v), step))
  return clampToLot(lot, offsetAlong(start, u, fit.p, v, fit.q))
}

/** A turned room with typed sides a along u and b along v (SPEC v19 rule 1), towards the side the drag's end is on. */
export function turnedSized(lot: HasLot, start: Vec2, end: Vec2, a: number, b: number, turn: number): Vec2 {
  const { u, v } = turnedAxes(turn)
  const d = { x: end.x - start.x, z: end.z - start.z }
  const fit = fitSides(lot, start, u, v, dot(d, u) < 0 ? -a : a, dot(d, v) < 0 ? -b : b)
  return clampToLot(lot, offsetAlong(start, u, fit.p, v, fit.q))
}

/**
 * A turned room's four sides, wound the way roomSegments winds them: the corners run counter-clockwise in the
 * turned frame, and a turn is a rotation, so every turn keeps that winding. A quarter turn is roomSegments itself.
 */
export function roomSegmentsTurned(start: Vec2, end: Vec2, turn: number): Segment[] {
  if (isQuarter(turn)) return roomSegments(start, end)
  const { u, v } = turnedAxes(turn)
  const d = { x: end.x - start.x, z: end.z - start.z }
  const [p0, p1] = [Math.min(0, dot(d, u)), Math.max(0, dot(d, u))]
  const [q0, q1] = [Math.min(0, dot(d, v)), Math.max(0, dot(d, v))]
  if (p1 - p0 < 1e-9 || q1 - q0 < 1e-9) return []
  const corners = [offsetAlong(start, u, p0, v, q0), offsetAlong(start, u, p1, v, q0), offsetAlong(start, u, p1, v, q1), offsetAlong(start, u, p0, v, q1)]
  return corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]])
}

/** The turn a room starts with when its press corner lies on a straight wall (SPEC v19 rule 1): that wall's direction, folded into [0, 90). */
export function wallTurnAt(doc: HouseDoc, levelId: Id, at: Vec2): number | null {
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId || arcOf(wall) || samePoint(wall.a, wall.b)) continue
    if (distance(pointAt(wall, closestAlong(wall, at)), at) > TOUCH) continue
    const degrees = (Math.atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x) * 180) / Math.PI
    // Folded into [0, 90); a wall within the quarter tolerance of 90° is a wall on 0°.
    const folded = ((degrees % 90) + 90) % 90
    return (folded > 90 - QUARTER_TOLERANCE ? 0 : folded) + 0
  }
  return null
}

/** Within this many metres a wall touches a point, the tolerance of the free-end test. */
const TOUCH = 0.01

/** Whether another wall on the level runs through or ends at `point`. */
const meetsOther = (point: Vec2, wall: Wall, walls: readonly Wall[]): boolean =>
  walls.some((other) => other.id !== wall.id && distance(pointAt(other, closestAlong(other, point)), point) <= TOUCH)

/** A wall's free end and the way the wall heads out of it: the tangent a curve leaves along (SPEC v19 rule 2). */
export interface FreeEnd {
  at: Vec2
  tangent: Vec2
}

/**
 * The free end nearest `at` within `radius` (an end no other wall on the level meets), with the tangent its wall
 * heads out along, or null. A chained curve starts on the arc just laid, so its end is free too.
 */
export function freeEndAt(doc: HouseDoc, levelId: Id, at: Vec2, radius: number): FreeEnd | null {
  const walls = Object.values(doc.walls).filter((wall) => wall.levelId === levelId)
  let best: FreeEnd | null = null
  let bestDistance = radius
  for (const wall of walls) {
    if (samePoint(wall.a, wall.b)) continue
    for (const end of ['a', 'b'] as const) {
      const point = wall[end]
      const d = distance(point, at)
      if (d > bestDistance || meetsOther(point, wall, walls)) continue
      // Out of the b end the wall heads along its tangent there; out of the a end, backwards along its tangent at a.
      const tangent = end === 'b' ? tangentAt(wall, arcLength(wall)) : tangentAt(wall, 0)
      best = { at: { ...point }, tangent: end === 'b' ? { ...tangent } : { x: -tangent.x + 0, z: -tangent.z + 0 } }
      bestDistance = d
    }
  }
  return best
}

/** v57 (SPEC v57 rule 8): whether a curve has any end on the level to carry on from. */
export function hasFreeEnd(doc: HouseDoc, levelId: Id): boolean {
  const walls = Object.values(doc.walls).filter((wall) => wall.levelId === levelId)
  return walls.some((wall) => !samePoint(wall.a, wall.b) && !(meetsOther(wall.a, wall, walls) && meetsOther(wall.b, wall, walls)))
}

/**
 * The walls a Curve drag lays (SPEC v19 rule 2): one arc leaving `start` along `tangent`, or null when that arc would
 * turn more than 180°. A drag that ends where it starts lays nothing.
 */
export function curveSegments(start: Vec2, end: Vec2, tangent: Vec2): Segment[] | null {
  if (samePoint(start, end)) return []
  const bulge = tangentBulge(start, tangent, end)
  return bulge === null ? null : [[start, end, bulge]]
}

/**
 * What a drag lays (SPEC v19 rules 1, 2): a turned room, a Curve arc from a free wall end, or the straight wall or
 * room as before. Null when a curve would turn too sharply: nothing is laid.
 */
export function layOut(kind: DrawKind, start: Vec2, end: Vec2, turn: number, tangent: Vec2 | null): Segment[] | null {
  if (kind === 'room') return roomSegmentsTurned(start, end, turn)
  if (tangent) return curveSegments(start, end, tangent)
  return wallSegments(start, end)
}

/**
 * A drag with a typed size (SPEC v14 rule 11): a wall takes `a` along the drag's direction; a room takes `a` along x
 * and `b` (`a` again when none) along z, towards the side the drag's end is on. The end clamps to the lot like any end.
 * Without a size the drag stands.
 */
export function sizedDrag(
  lot: HasLot,
  kind: DrawKind,
  drag: { start: Vec2; end: Vec2 },
  size: TypedSize | null,
  turn = 0,
): { start: Vec2; end: Vec2 } {
  if (!size) return drag
  if (kind === 'room' && !isQuarter(turn)) return { start: drag.start, end: turnedSized(lot, drag.start, drag.end, size.a, size.b ?? size.a, turn) }
  if (kind === 'room') return { start: drag.start, end: clampToLot(lot, cornerAlong(drag.start, drag.end, size.a, size.b ?? size.a)) }
  // A wall keeps its direction: a length past the lot edge is shortened along it, not bent to the corner.
  return { start: drag.start, end: shortenToLot(lot, drag.start, pointAlong(drag.start, drag.end, size.a)) }
}

/** A room side in metres, rounded as the other labels are (2 decimals, no trailing zeros). */
const side = (metres: number): string => String(Number(Math.abs(metres).toFixed(2)))

export function ghostLabel(kind: DrawKind, start: Vec2, end: Vec2, turn = 0): string {
  if (kind === 'room' && !isQuarter(turn)) {
    // The sides along u and v, which are the room's own sizes.
    const { u, v } = turnedAxes(turn)
    const d = { x: end.x - start.x, z: end.z - start.z }
    return `${side(dot(d, u))} × ${side(dot(d, v))} m`
  }
  if (kind === 'room') return `${side(end.x - start.x)} × ${side(end.z - start.z)} m`
  const length = formatMetres(distance(start, end))
  if (start.x === end.x || start.z === end.z) return length
  // Counter-clockwise from +x seen from above (as rotation.y turns), folded onto 0–179°.
  const degrees = Math.round((Math.atan2(start.z - end.z, end.x - start.x) * 180) / Math.PI)
  return `${length} · ${(degrees + 360) % 180}°`
}

/**
 * The bend a dragged bend lands on, within reach (SPEC v11 rule 7), or null for the raw bend: when object
 * snapping is off for this pointer (Ctrl, or the switch), or no smooth bend is in reach.
 */
export function smoothCatch(wall: Wall, doc: HouseDoc, raw: number, radius: number, snapOn: boolean): number | null {
  return snapOn ? snapBend(raw, wallSmoothBends(doc, wall), radius) : null
}

/**
 * The bend a bend handle's drag asks for with the pointer over `point` (SPEC v11 rule 7): a smooth bend within `radius`
 * of the pointer, else the bend on the 25 cm steps. v44: read against the pointer itself, not its step, so a smooth bend
 * off the steps can be caught zoomed in, where `radius` is smaller than the distance to its nearest step.
 */
export function bendUnder(wall: Wall, doc: HouseDoc, point: Vec2, radius: number, snapOn: boolean): { bulge: number; smooth: boolean } {
  const smooth = smoothCatch(wall, doc, bowUnder(wall, point), radius, snapOn)
  return smooth === null ? { bulge: bulgeUnder(wall, point), smooth: false } : { bulge: smooth, smooth: true }
}

/** Within this many metres of a smooth bend, a wall already is it (the tolerance smoothWall uses). */
const SAME_BEND = 0.001

/**
 * "Make smooth" (SPEC v11 rule 7): the wall, and the roof edges on it, take their smoothest bend as one undo
 * step. Says why it cannot; changes nothing when the wall is smooth already.
 */
export function makeSmooth(ids: Ids): void {
  const { doc, commit } = useHouse.getState()
  const all = listOf(ids)
  let next = doc
  const refused: string[] = []
  // v57: of several each as those before it left its corners.
  for (const id of all) {
    const result = smoothWall(next, id)
    if ('error' in result) refused.push(result.error)
    else if ('doc' in result) next = result.doc
  }
  if (next !== doc)
    commit('Make smooth', (draft) => {
      draft.walls = next.walls
      draft.openings = next.openings
      draft.shapes = next.shapes
      // A member wall split or joined stays in its repeat (SPEC v13 rule 15).
      draft.repeats = next.repeats
      draft.roofs = next.roofs
    })
  if (refused.length > 0) useUI.getState().toast(refusedText(refused, all.length))
}

/** Whether "Make smooth" can change this wall: a smooth bend to take, and not already on it. */
export function canMakeSmooth(doc: HouseDoc, wall: Wall): boolean {
  const nearest = smoothestBend(wall.bulge, wallSmoothBends(doc, wall))
  return nearest !== null && Math.abs(nearest - wall.bulge) > SAME_BEND
}
