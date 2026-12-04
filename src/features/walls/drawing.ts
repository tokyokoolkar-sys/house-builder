// What a drag with the wall or room tool means, before it touches the doc.
import { WALL_GRID_STEP } from '../../core/constants'
import { distance } from '../../core/geometry'
import { clampToLot, snapToGrid } from '../../core/snap'
import type { Vec2 } from '../../core/types'
import type { Segment } from './graph'
import { samePoint } from './planar'

export type DrawKind = 'wall' | 'room'

export const snapPoint = (p: Vec2): Vec2 => clampToLot(snapToGrid(p, WALL_GRID_STEP))

/** Where a drag from `start` (already snapped) ends with the pointer at `pointer`. */
export function dragEnd(kind: DrawKind, start: Vec2, pointer: Vec2): Vec2 {
  if (kind === 'room') return snapPoint(pointer)
  // v1 walls are axis-aligned. Judged on the raw pointer, which is finer than the grid.
  const alongX = Math.abs(pointer.x - start.x) >= Math.abs(pointer.z - start.z)
  return snapPoint(alongX ? { x: pointer.x, z: start.z } : { x: start.x, z: pointer.z })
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
  if (kind === 'wall') return `${distance(start, end)} m`
  return `${Math.abs(end.x - start.x)} × ${Math.abs(end.z - start.z)} m`
}
