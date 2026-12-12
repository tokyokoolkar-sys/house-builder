// What a drag with the wall or room tool means, before it touches the doc.
import { LOT_HALF } from '../../core/constants'
import { distance } from '../../core/geometry'
import { clampToLot, snapToGrid, wallStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import type { Segment } from './graph'
import { formatMetres } from './label'
import { cornerAlong, pointAlong, shortenToLot, type TypedSize } from '../sizes/typedSize'
import { samePoint } from './planar'
import { smoothestBend, smoothWall, snapBend, wallSmoothBends } from './smooth'

export type DrawKind = 'wall' | 'room'

export const snapPoint = (p: Vec2): Vec2 => clampToLot(snapToGrid(p, wallStep()))

/** The wall grid, the fallback of every wall-tool snap when no object is caught (SPEC v11 rule 1). */
export const wallGrid = (p: Vec2): Vec2 => snapToGrid(p, wallStep())

/** An object-snap catch: where the point lands, and whether it lands exactly (a point or a crossing), not sliding along a line. */
export interface Catch {
  at: Vec2
  exact: boolean
}

/** Whole grid steps from `from` towards `direction` that stay on the lot. */
const stepsInLot = (from: number, direction: number) =>
  direction === 0 ? Infinity : Math.floor((LOT_HALF - from * direction) / wallStep() + 1e-9)

/** The grid point on the nearest of the eight 45° rays from `start`, judged on the raw pointer. */
function endOnRay(start: Vec2, pointer: Vec2): Vec2 {
  const dx = pointer.x - start.x
  const dz = pointer.z - start.z
  const angle = (Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) * Math.PI) / 4
  // One grid step along the ray: (1, 0), (1, 1) and so on.
  const sx = Math.round(Math.cos(angle)) + 0
  const sz = Math.round(Math.sin(angle)) + 0
  const step = wallStep()
  const nearest = Math.round((dx * sx + dz * sz) / ((sx * sx + sz * sz) * step))
  const steps = Math.max(0, Math.min(nearest, stepsInLot(start.x, sx), stepsInLot(start.z, sz)))
  return { x: start.x + sx * steps * step + 0, z: start.z + sz * steps * step + 0 }
}

/**
 * Where a drag from `start` (already snapped) ends with the pointer at `pointer`.
 * `free` (Shift) lets a wall end on any grid point. A catch by object snapping (`caught`, null when none)
 * is where a room or a free wall ends; a wall on its 45° ray takes an exact catch off the ray, and otherwise
 * keeps the ray lock.
 */
export function dragEnd(kind: DrawKind, start: Vec2, pointer: Vec2, free = false, caught: Catch | null = null): Vec2 {
  if (kind === 'room' || free) return caught ? caught.at : snapPoint(pointer)
  return caught?.exact ? caught.at : endOnRay(start, pointer)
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

/**
 * A drag with a typed size (SPEC v14 rule 11): a wall takes `a` along the drag's direction; a room takes `a` along x
 * and `b` (`a` again when none) along z, towards the side the drag's end is on. The end clamps to the lot like any end.
 * Without a size the drag stands.
 */
export function sizedDrag(kind: DrawKind, drag: { start: Vec2; end: Vec2 }, size: TypedSize | null): { start: Vec2; end: Vec2 } {
  if (!size) return drag
  if (kind === 'room') return { start: drag.start, end: clampToLot(cornerAlong(drag.start, drag.end, size.a, size.b ?? size.a)) }
  // A wall keeps its direction: a length past the lot edge is shortened along it, not bent to the corner.
  return { start: drag.start, end: shortenToLot(drag.start, pointAlong(drag.start, drag.end, size.a)) }
}

/** A room side in metres, rounded as the other labels are (2 decimals, no trailing zeros). */
const side = (metres: number): string => String(Number(Math.abs(metres).toFixed(2)))

export function ghostLabel(kind: DrawKind, start: Vec2, end: Vec2): string {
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

/** Within this many metres of a smooth bend, a wall already is it (the tolerance smoothWall uses). */
const SAME_BEND = 0.001

/**
 * "Make smooth" (SPEC v11 rule 7): the wall, and the roof edges on it, take their smoothest bend as one undo
 * step. Says why it cannot; changes nothing when the wall is smooth already.
 */
export function makeSmooth(wallId: Id): void {
  const result = smoothWall(useHouse.getState().doc, wallId)
  if ('error' in result) return useUI.getState().toast(result.error)
  if (!('doc' in result)) return
  useHouse.getState().commit('Make smooth', (draft) => {
    draft.walls = result.doc.walls
    draft.openings = result.doc.openings
    draft.shapes = result.doc.shapes
    // A member wall split or joined stays in its repeat (SPEC v13 rule 15).
    draft.repeats = result.doc.repeats
    draft.roofs = result.doc.roofs
  })
}

/** Whether "Make smooth" can change this wall: a smooth bend to take, and not already on it. */
export function canMakeSmooth(doc: HouseDoc, wall: Wall): boolean {
  const nearest = smoothestBend(wall.bulge, wallSmoothBends(doc, wall))
  return nearest !== null && Math.abs(nearest - wall.bulge) > SAME_BEND
}
