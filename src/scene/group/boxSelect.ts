// What the selection box takes (SPEC v8 Q12): every object of one level lying wholly inside it on
// screen. Openings are never taken: they travel with their wall. A free shape is taken by the corners of the
// box round it where it stands (SPEC v10 Q21).
import { bottomOf, levelBase, levelTop, stairRise } from '../../core/levels'
import { selectableIn } from '../../core/lockFlags'
import { stairFootprint } from '../../core/stairs'
import type { HouseDoc, Id, Selection, Vec2 } from '../../core/types'
import { shapeCorners } from '../../features/shapes/geometry'
import { polyline } from '../../features/walls/arc'
import { floorOutline } from '../../features/floors/floorOutline'
import { furnitureCorners, furnitureLift } from '../../features/furniture/furniturePose'
import type { Point3 } from '../arrowMath'
import { allInside, type Rect, type Screen } from './math'

/** Where a world point shows on screen; null behind the camera. */
export type Project = (point: Point3) => Screen | null

export function boxSelection(doc: HouseDoc, levelId: Id, rect: Rect, project: Project): Selection[] {
  const found: Selection[] = []
  const base = levelBase(doc, levelId)
  const inside = (points: readonly Vec2[], y = base) => allInside(rect, points.map(({ x, z }) => project({ x, y, z })))
  const take = <T extends { id: Id; levelId: Id }>(
    kind: Exclude<Selection['kind'], 'room' | 'opening'>,
    record: Record<Id, T>,
    holds: (one: T) => boolean,
  ) => {
    for (const one of Object.values(record)) if (one.levelId === levelId && holds(one)) found.push({ kind, id: one.id })
  }

  take('wall', doc.walls, (wall) => inside(polyline(wall)))
  take('floor', doc.floors, (floor) => inside(floorOutline(floor)))
  take('void', doc.voids, (shape) => inside(floorOutline(shape)))
  // A roof is drawn up on its level's top, so that is where the box has to reach it.
  take('roof', doc.roofs, (roof) => inside(roof.nodes, levelTop(doc, levelId) + roof.baseOffset))
  take('column', doc.columns, ({ at, width }) => {
    const half = width / 2
    return inside([
      { x: at.x - half, z: at.z - half },
      { x: at.x + half, z: at.z - half },
      { x: at.x + half, z: at.z + half },
      { x: at.x - half, z: at.z + half },
    ])
  })
  // v13: a stair on a platform is inside the box at its bottom, and rises as far as its own rise.
  take('stair', doc.stairs, (stair) => inside(stairFootprint(stair, stairRise(doc, stair)), base + bottomOf(stair)))
  take('shape', doc.shapes, (shape) => allInside(rect, shapeCorners(doc, shape).map(project)))
  // v18: a piece by its body's corners, at its foot.
  take('furniture', doc.furniture, (piece) => inside(furnitureCorners(piece), base + furnitureLift(doc, piece)))
  for (const room of Object.values(doc.rooms)) {
    if (room.levelId === levelId && inside([room.at])) found.push({ kind: 'room', id: room.id, levelId, at: { ...room.at } })
  }
  // A locked or hidden object is never taken (SPEC v14 rules 2 and 14).
  return found.filter((one) => selectableIn(doc, one))
}
