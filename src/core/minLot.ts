// v19: the smallest lot the house fits on (SPEC v19 rule 4): everything built, on every level, plus LOT_MARGIN round it.
// Kept apart from core/lot, which every snapping and drawing reader imports, as this one reads the whole house.
import { LOT_MARGIN } from './constants'
import { levelIndex, stairRise } from './levels'
import { ceilToLotStep, clampLotSide, lotOf } from './lot'
import { stairFootprint } from './stairs'
import type { HouseDoc, Lot, Vec2 } from './types'
import { furnitureCorners } from '../features/furniture/furniturePose'
import { expandRepeats } from '../features/repeat/expand'
import { shapeCorners } from '../features/shapes/geometry'
import { curveBounds, type Bounds } from '../features/walls/arc'

/** The bounds of a closed outline, each edge bent by its bulge (absent = straight). */
function outlineBounds(nodes: readonly Vec2[], bulges: readonly number[] | undefined): Bounds[] {
  return nodes.map((a, i) => curveBounds({ a, b: nodes[(i + 1) % nodes.length], bulge: bulges?.[i] ?? 0 }))
}

const pointBounds = (p: Vec2): Bounds => ({ minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z })

/**
 * How far what is built reaches from the lot's centre, each way: the largest |x| and |z| of every wall (its arc's
 * bulge too), floor and roof outline, column, stair, railing, piece of furniture and shape, with a repeat's copies.
 * { x: 0, z: 0 } on an empty lot.
 */
export function builtReach(doc: HouseDoc): { x: number; z: number } {
  const house = Object.keys(doc.repeats).length > 0 ? expandRepeats(doc) : doc
  const boxes: Bounds[] = [
    ...Object.values(house.walls).map((wall) => curveBounds(wall)),
    ...Object.values(house.floors).flatMap((floor) => outlineBounds(floor.nodes, floor.bulges)),
    ...Object.values(house.roofs).flatMap((roof) => outlineBounds(roof.nodes, roof.bulges)),
    ...Object.values(house.columns).map(({ at, width }) => ({ minX: at.x - width / 2, maxX: at.x + width / 2, minZ: at.z - width / 2, maxZ: at.z + width / 2 })),
    ...Object.values(house.stairs).flatMap((stair) =>
      (levelIndex(house, stair.levelId) >= 0 ? stairFootprint(stair, stairRise(house, stair)) : [stair.at]).map(pointBounds),
    ),
    ...Object.values(house.railings).flatMap((railing) => railing.nodes.map(pointBounds)),
    ...Object.values(house.furniture).flatMap((piece) => furnitureCorners(piece).map(pointBounds)),
    ...Object.values(house.shapes).flatMap((shape) => shapeCorners(house, shape).map(({ x, z }) => pointBounds({ x, z }))),
  ]
  let x = 0
  let z = 0
  for (const box of boxes) {
    x = Math.max(x, -box.minX, box.maxX)
    z = Math.max(z, -box.minZ, box.maxZ)
  }
  return { x, z }
}

/** The smallest lot for the house: what is built plus LOT_MARGIN on each side, up to the next 0.5 m, at least LOT_MIN. */
export function minLot(doc: HouseDoc): Lot {
  const reach = builtReach(doc)
  return { w: clampLotSide(ceilToLotStep(2 * (reach.x + LOT_MARGIN))), d: clampLotSide(ceilToLotStep(2 * (reach.z + LOT_MARGIN))) }
}

/**
 * The lot the Lot card may set (SPEC v19 rule 4): each side LOT_MIN..LOT_MAX, and never below the smallest lot. A lot
 * already tighter than that (a house built to the 24 m lot's edge before v19) may keep its size, but not shrink further.
 */
export function settleLot(doc: HouseDoc, want: Lot): Lot {
  const least = minLot(doc)
  const now = lotOf(doc)
  return { w: clampLotSide(want.w, Math.min(least.w, now.w)), d: clampLotSide(want.d, Math.min(least.d, now.d)) }
}

/**
 * The lot a loaded house gets (SPEC v19 rule 4: loading never moves an object because of the lot): a side that what is
 * built reaches past grows to the smallest lot's, capped at LOT_MAX. A side it stays within is kept as saved, even
 * closer than the margin, so every house saved before v19 keeps its 24 m lot.
 */
export function fittedLot(doc: HouseDoc, lot: Lot): Lot {
  const reach = builtReach(doc)
  const least = minLot(doc)
  const past = (r: number, side: number) => r > side / 2 + 1e-6
  return { w: past(reach.x, lot.w) ? clampLotSide(least.w, lot.w) : lot.w, d: past(reach.z, lot.d) ? clampLotSide(least.d, lot.d) : lot.d }
}
