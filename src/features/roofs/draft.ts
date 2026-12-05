// The roof tool's in-progress outline, and the rules for when it may close.
import { SHAPE_GRID_STEP, SNAP_RADIUS } from '../../core/constants'
import { distance, isSimplePolygon } from '../../core/geometry'
import { clampToLot, snapToGrid, snapToPoints } from '../../core/snap'
import type { HouseDoc, RoofStyle, Vec2 } from '../../core/types'
import { isRectangle } from './geometry'

const EPSILON = 1e-9

export const CROSSING_MESSAGE = "A roof can't cross itself"
export const GABLE_MESSAGE = 'Gable roofs need a rectangle of 4 points'

/** A click on the same spot as the last node adds nothing, so the same array comes back. */
export function addNode(nodes: readonly Vec2[], point: Vec2): Vec2[] {
  const last = nodes.at(-1)
  if (last && distance(last, point) < EPSILON) return nodes as Vec2[]
  return [...nodes, { x: point.x, z: point.z }]
}

/** At least three nodes, and the pointer back on the first one. */
export function closesShape(nodes: readonly Vec2[], point: Vec2): boolean {
  return nodes.length >= 3 && distance(point, nodes[0]) <= SNAP_RADIUS
}

/** A click on the first node before the shape can close: nothing to add, so it is ignored. */
export function onFirstNode(nodes: readonly Vec2[], point: Vec2): boolean {
  return nodes.length > 0 && distance(point, nodes[0]) <= SNAP_RADIUS
}

/** Two points on the same grid spot, so a snapped pointer that did not move does not count as a change. */
export function sameSpot(a: Vec2, b: Vec2): boolean {
  return a.x === b.x && a.z === b.z
}

/** Why this outline cannot become a roof of this style, or null when it can. */
export function closingError(nodes: readonly Vec2[], style: RoofStyle): string | null {
  if (!isSimplePolygon(nodes)) return CROSSING_MESSAGE
  if (style === 'gable' && !isRectangle(nodes)) return GABLE_MESSAGE
  return null
}

/** The wall corners that roof points snap to first. */
export function wallCorners(doc: HouseDoc): Vec2[] {
  return Object.values(doc.walls).flatMap((wall) => [wall.a, wall.b])
}

/** Wall corners within 0.3 m, else the 0.5 m grid, always on the lot. */
export function snapRoofPoint(point: Vec2, corners: readonly Vec2[]): Vec2 {
  const snapped = snapToPoints(point, corners) ?? snapToGrid(point, SHAPE_GRID_STEP)
  return clampToLot(snapped)
}
