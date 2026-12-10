// Dragging an attached shape's body (SPEC v10 Q14): it slides along its wall, a box up and down it too, and pulled
// more than 0.5 m off the wall's line it comes away. Pure.
import { Plane, Vector3, type Ray } from 'three'
import { bottomOf, levelBase, wallTop } from '../../core/levels'
import { onLot } from '../../core/pullEdge'
import { snapToGrid } from '../../core/snap'
import type { FreeShape, HouseDoc, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, closestAlong, leftNormalAt, pointAt } from '../walls/arc'
import { followWall, freed, type Attached } from './attach'
import { snapTo } from './wallSnap'

/** further than this from the wall's line, the shape comes away from it */
export const DETACH_DISTANCE = 0.5
/** a view steeper than this (the ray's downward part), or this near to along the wall, is read on the plan */
const STEEP = 0.9
const EDGE_ON = 0.2

/** Where the drag took hold, from the shape: it keeps that grip, so a press near a corner does not jump it. */
export interface SlideGrip {
  /** the press's distance from the wall's line toward its left: the drag is read on the plane there */
  depth: number
  /** added to the pointer's place along the wall to give the offset */
  along: number
  /** added to the pointer's height above the level floor to give the lift */
  lift: number
  /** added to the pointer on the plan to give `at`, once the shape has come away in a view from above */
  plan: Vec2
  /** the press's height in the world */
  y: number
}

export function slideGrip(doc: HouseDoc, shape: Attached, press: { x: number; y: number; z: number }): SlideGrip {
  const wall = doc.walls[shape.attach.wallId]
  const along = closestAlong(wall, press)
  const on = pointAt(wall, along)
  const left = leftNormalAt(wall, along)
  return {
    depth: (press.x - on.x) * left.x + (press.z - on.z) * left.z,
    along: shape.attach.offset - along,
    lift: shape.lift - (press.y - levelBase(doc, shape.levelId)),
    plan: { x: shape.at.x - press.x, z: shape.at.z - press.z },
    y: press.y,
  }
}

/** How far a plan point is from the wall's line: a straight wall's runs on past its ends, a curve's does not. */
function offLine(wall: Wall, point: Vec2): number {
  const along = closestAlong(wall, point)
  const on = pointAt(wall, along)
  if (arcOf(wall)) return Math.hypot(point.x - on.x, point.z - on.z)
  const left = leftNormalAt(wall, along)
  return Math.abs((point.x - on.x) * left.x + (point.z - on.z) * left.z)
}

const hit = new Vector3()

/**
 * The shape as a drag has it: `shape` is as it was pressed, `at` the offset it showed last (a curved wall is read on
 * its tangent there), `ray` the pointer's. Over the wall it slides, its offset (held to the wall's length) and a box's
 * lift on `step`. Below the wall's floor, or well above its top, the pointer is on the floor in front of or behind it,
 * and there, more than 0.5 m off the wall's line, the shape comes away and stands under the pointer, turned as it was.
 * Null where the pointer says nothing, or off the lot.
 */
export function slid(doc: HouseDoc, shape: Attached, grip: SlideGrip, ray: Ray, step: number, at = shape.attach.offset): FreeShape | null {
  const wall = doc.walls[shape.attach.wallId]
  if (!wall) return null
  const base = levelBase(doc, shape.levelId)
  const top = wallTop(doc, wall)
  const left = leftNormalAt(wall, Math.min(arcLength(wall), Math.max(0, at)))
  const on = pointAt(wall, Math.min(arcLength(wall), Math.max(0, at)))
  const normal = new Vector3(left.x, 0, left.z)
  const steep = Math.abs(ray.direction.y) > STEEP || Math.abs(ray.direction.dot(normal)) < EDGE_ON

  let point: Vec2 | null = null
  /** the pointer's height above the level floor; null in a view from above, which says nothing of height */
  let height: number | null = null
  if (!steep) {
    const through = new Vector3(on.x + left.x * grip.depth, 0, on.z + left.z * grip.depth)
    if (ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(normal, through), hit)) {
      height = hit.y - base
      if (height >= 0 && height <= top + DETACH_DISTANCE) point = { x: hit.x, z: hit.z }
    }
  }
  if (!point) {
    if (!ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -(steep ? grip.y : base)), hit)) return null
    point = { x: hit.x, z: hit.z }
    if (offLine(wall, point) > DETACH_DISTANCE) {
      const stands = snapToGrid(steep ? { x: point.x + grip.plan.x, z: point.z + grip.plan.z } : point, step)
      return onLot(stands) ? { ...freed(doc, shape), at: stands } : null
    }
  }

  const offset = Math.min(arcLength(wall), Math.max(0, snapTo(closestAlong(wall, point) + grip.along, step)))
  // A prism keeps its height: only a box rides up and down its wall.
  const lift =
    shape.kind === 'prism' || height === null
      ? shape.lift
      : Math.min(Math.max(bottomOf(wall), top - shape.size.y), Math.max(bottomOf(wall), snapTo(height + grip.lift, step)))
  return followWall(doc, { ...shape, lift, attach: { ...shape.attach, offset } })
}
