// Floor outline rules: where a node may go, when a shape may close. Pure, tested.
import { GROUND_LEVEL_ID, MIN_SHAPE_NODES, SHAPE_GRID_STEP, SNAP_RADIUS } from '../../core/constants'
import { distance, isSimplePolygon, signedArea } from '../../core/geometry'
import { clampToLot, snapToGrid, snapToPoints } from '../../core/snap'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { wallMidpoint } from '../walls'

/** Closer than this, two points are the same spot. */
const SAME_SPOT = 1e-6
/** Below this, an outline encloses nothing. */
const NO_AREA = 1e-9

export const sameSpot = (a: Vec2, b: Vec2): boolean => distance(a, b) < SAME_SPOT

/** Where one wall offers snap points: its two ends, plus the arc midpoint when it curves. */
export function wallSnapPoints(wall: Wall): Vec2[] {
  if (wall.bulge === 0) return [wall.a, wall.b]
  return [wall.a, wall.b, wallMidpoint(wall)]
}

/** Where a floor edge may snap: the ends of every wall of its level, and the midpoint of every curved one. */
export function wallSnapTargets(doc: HouseDoc, levelId: Id = GROUND_LEVEL_ID): Vec2[] {
  return Object.values(doc.walls)
    .filter((wall) => wall.levelId === levelId)
    .flatMap(wallSnapPoints)
}

/**
 * Wall ends win over the grid, so a floor edge meets the walls exactly. The
 * clamp comes last: a wall end is always on the lot, but a grid point may not be.
 */
export function snapFloorPoint(p: Vec2, endpoints: readonly Vec2[]): Vec2 {
  const snapped = snapToPoints(p, endpoints, SNAP_RADIUS) ?? snapToGrid(p, SHAPE_GRID_STEP)
  return clampToLot(snapped)
}

/** Why an outline cannot close; only meaningful when canClose is false. */
export function refusal(nodes: readonly Vec2[]): string {
  return Math.abs(signedArea(nodes)) < NO_AREA ? 'A floor needs some area' : "A floor can't cross itself"
}

/** A click near the first node closes the shape, but only once there are enough nodes to close. */
export function closesShape(nodes: readonly Vec2[], p: Vec2): boolean {
  return nodes.length >= MIN_SHAPE_NODES && distance(p, nodes[0]) <= SNAP_RADIUS
}

/** The shared validity rule: the same one a dragged node has to pass. */
export function canClose(nodes: readonly Vec2[]): boolean {
  return isSimplePolygon(nodes)
}

/**
 * Returns the same array when the click adds nothing, so callers can tell nothing changed:
 * a repeat of the last node, or, before the shape can close, a click on its first node
 * (closing needs MIN_SHAPE_NODES, so that click would only add a duplicate).
 */
export function addNode(nodes: readonly Vec2[], p: Vec2): readonly Vec2[] {
  const last = nodes.at(-1)
  if (last && sameSpot(last, p)) return nodes
  if (nodes.length < MIN_SHAPE_NODES && nodes.length > 0 && sameSpot(nodes[0], p)) return nodes
  return [...nodes, { x: p.x, z: p.z }]
}
