// What a drag with the wall or room tool means, before it touches the doc.
import { LOT_HALF, WALL_GRID_STEP } from '../../core/constants'
import { distance } from '../../core/geometry'
import { clampToLot, snapToGrid } from '../../core/snap'
import type { Vec2 } from '../../core/types'
import type { Segment } from './graph'
import { formatMetres } from './label'
import { samePoint } from './planar'

export type DrawKind = 'wall' | 'room'

export const snapPoint = (p: Vec2): Vec2 => clampToLot(snapToGrid(p, WALL_GRID_STEP))

/** Whole grid steps from `from` towards `direction` that stay on the lot. */
const stepsInLot = (from: number, direction: number) =>
  direction === 0 ? Infinity : Math.floor((LOT_HALF - from * direction) / WALL_GRID_STEP + 1e-9)

/** The grid point on the nearest of the eight 45° rays from `start`, judged on the raw pointer. */
function endOnRay(start: Vec2, pointer: Vec2): Vec2 {
  const dx = pointer.x - start.x
  const dz = pointer.z - start.z
  const angle = (Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) * Math.PI) / 4
  // One grid step along the ray: (1, 0), (1, 1) and so on.
  const sx = Math.round(Math.cos(angle)) + 0
  const sz = Math.round(Math.sin(angle)) + 0
  const nearest = Math.round((dx * sx + dz * sz) / ((sx * sx + sz * sz) * WALL_GRID_STEP))
  const steps = Math.max(0, Math.min(nearest, stepsInLot(start.x, sx), stepsInLot(start.z, sz)))
  return { x: start.x + sx * steps * WALL_GRID_STEP + 0, z: start.z + sz * steps * WALL_GRID_STEP + 0 }
}

/**
 * Where a drag from `start` (already snapped) ends with the pointer at `pointer`.
 * `free` (Shift) lets a wall end on any grid point.
 */
export function dragEnd(kind: DrawKind, start: Vec2, pointer: Vec2, free = false): Vec2 {
  return kind === 'room' || free ? snapPoint(pointer) : endOnRay(start, pointer)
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

export function ghostLabel(kind: DrawKind, start: Vec2, end: Vec2): string {
  if (kind === 'room') return `${Math.abs(end.x - start.x)} × ${Math.abs(end.z - start.z)} m`
  const length = formatMetres(distance(start, end))
  if (start.x === end.x || start.z === end.z) return length
  // Counter-clockwise from +x seen from above (as rotation.y turns), folded onto 0–179°.
  const degrees = Math.round((Math.atan2(start.z - end.z, end.x - start.x) * 180) / Math.PI)
  return `${length} · ${(degrees + 360) % 180}°`
}
