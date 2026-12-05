// The roof tool's in-progress outline, the rules for when an outline may be a roof,
// and where its points snap.
import { SHAPE_GRID_STEP, SNAP_RADIUS } from '../../core/constants'
import { distance } from '../../core/geometry'
import { clampToLot, snapToGrid, snapToPoints } from '../../core/snap'
import type { HouseDoc, Id, RoofStyle, Vec2, Wall } from '../../core/types'
import { curveClosestAlong, curvePointAt, wallMidpoint, type Curve } from '../walls'
import { circleOf, isSimpleOutline, isStraightRectangle } from './outline'

const EPSILON = 1e-9

export const CROSSING_MESSAGE = "A roof can't cross itself"
export const GABLE_MESSAGE = 'Gable roofs need a rectangle of 4 points'
export const CONE_MESSAGE = 'Cone roofs need a round outline'
export const TWO_POINT_MESSAGE = 'A roof of 2 points needs both edges curved'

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

/** Every edge straight, as a drawn outline's are. */
export const straight = (nodes: readonly Vec2[]): number[] => nodes.map(() => 0)

/** Why this outline cannot be a roof of this style, or null when it can. */
export function closingError(nodes: readonly Vec2[], style: RoofStyle, bulges: readonly number[] = straight(nodes)): string | null {
  if (nodes.length === 2 && (bulges[0] === 0 || bulges[1] === 0)) return TWO_POINT_MESSAGE
  if (!isSimpleOutline(nodes, bulges)) return CROSSING_MESSAGE
  if (style === 'gable' && !isStraightRectangle(nodes, bulges)) return GABLE_MESSAGE
  if (style === 'cone' && !circleOf(nodes, bulges)) return CONE_MESSAGE
  return null
}

/** Where one wall offers snap points: its two ends, plus the arc midpoint when it curves. */
export function wallSnapPoints(wall: Wall): Vec2[] {
  if (wall.bulge === 0) return [wall.a, wall.b]
  return [wall.a, wall.b, wallMidpoint(wall)]
}

/** The points that roof points snap to first: wall ends, curved-wall midpoints and column centres, on one level. */
export function roofSnapPoints(doc: HouseDoc, levelId: Id): Vec2[] {
  return [
    ...Object.values(doc.walls).filter((wall) => wall.levelId === levelId).flatMap(wallSnapPoints),
    ...Object.values(doc.columns)
      .filter((column) => column.levelId === levelId)
      .map((column) => column.at),
  ]
}

/** The nearest point of any of these curves within the snap radius, or null. */
function snapToCurves(point: Vec2, curves: readonly Curve[]): Vec2 | null {
  return snapToPoints(
    point,
    curves.map((curve) => curvePointAt(curve, curveClosestAlong(curve, point))),
  )
}

/** Snap points within 0.3 m, else the nearest curve within 0.3 m, else the 0.5 m grid, always on the lot. */
export function snapRoofPoint(point: Vec2, targets: readonly Vec2[], curves: readonly Curve[] = []): Vec2 {
  const snapped = snapToPoints(point, targets) ?? snapToCurves(point, curves) ?? snapToGrid(point, SHAPE_GRID_STEP)
  return clampToLot(snapped)
}

/** Where a roof point placed at `point` goes on this level of the house. */
export const snapInHouse = (point: Vec2, doc: HouseDoc, levelId: Id): Vec2 =>
  snapRoofPoint(
    point,
    roofSnapPoints(doc, levelId),
    Object.values(doc.walls).filter((wall) => wall.bulge !== 0 && wall.levelId === levelId),
  )
