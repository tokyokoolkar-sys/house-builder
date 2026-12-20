// v19: the smallest lot the house fits on (SPEC v19 rule 4). It measures what the tools hold to the lot, not drawn
// bodies: wall ends and an arc's bounds (walls/graph `onLot`), floor, roof and railing points, the centres of columns,
// furniture and free shapes, and a stair's footprint corners (stairs/stairRules `stairProblem`). Repeat copies and roof
// overhangs are left out, as no tool holds them to the lot. So whatever a tool could place on a lot never grows it.
// Kept apart from core/lot, which every snapping reader imports, as this one reads the whole house.
import { LOT_STEP } from './constants'
import { levelIndex, stairRise } from './levels'
import { ceilToLotStep, clampLotSide, lotOf } from './lot'
import { stairFootprint } from './stairs'
import type { HouseDoc, Lot, Vec2 } from './types'
import { curveBounds, type Bounds } from '../features/walls/arc'
import { floorEdgeBounds } from '../features/floors/floorOutline'
import { hasSmooth } from '../features/roofs/smoothPoints'

const pointBounds = (p: Vec2): Bounds => ({ minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z })

/** How far what the tools hold to the lot reaches from its centre, each way; { x: 0, z: 0 } on an empty lot. */
export function builtReach(doc: HouseDoc): { x: number; z: number } {
  const boxes: Bounds[] = [
    ...Object.values(doc.walls).map((wall) => curveBounds(wall)),
    // v19: a floor's bent edge counts by its curve (floorEdgeBounds: a straight edge's box is its two nodes).
    ...Object.values(doc.floors).flatMap((floor) => floorEdgeBounds(floor)),
    // v46: a flat roof's curves through Smooth points by their curves, as a floor's bent edges are.
    ...Object.values(doc.roofs).flatMap((roof) =>
      roof.style === 'flat' && hasSmooth(roof.smooth) ? floorEdgeBounds(roof) : roof.nodes.map(pointBounds),
    ),
    ...Object.values(doc.railings).flatMap((railing) => railing.nodes.map(pointBounds)),
    ...Object.values(doc.columns).map((column) => pointBounds(column.at)),
    ...Object.values(doc.furniture).map((piece) => pointBounds(piece.at)),
    // An attached shape stands where its wall has it; the wall is measured.
    ...Object.values(doc.shapes).flatMap((shape) => (shape.attach ? [] : [pointBounds(shape.at)])),
    ...Object.values(doc.stairs).flatMap((stair) =>
      (levelIndex(doc, stair.levelId) >= 0 ? stairFootprint(stair, stairRise(doc, stair)) : [stair.at]).map(pointBounds),
    ),
  ]
  let x = 0
  let z = 0
  for (const box of boxes) {
    x = Math.max(x, -box.minX, box.maxX)
    z = Math.max(z, -box.minZ, box.maxZ)
  }
  return { x, z }
}

/** The smallest lot for the house: the measured reach both ways from 0, up to the next 0.5 m, LOT_MIN..LOT_MAX. */
export function minLot(doc: HouseDoc): Lot {
  const reach = builtReach(doc)
  return { w: clampLotSide(ceilToLotStep(2 * reach.x)), d: clampLotSide(ceilToLotStep(2 * reach.z)) }
}

/**
 * The Lot card's lower bound, per side: the smallest lot, but never more than the lot as it is (a saved lot may be
 * off the 0.5 m steps, or an old house may reach past its 24 m lot), so "Smallest" is never bigger than the lot shown.
 */
export function lotFloor(doc: HouseDoc): Lot {
  const least = minLot(doc)
  const now = lotOf(doc)
  return { w: Math.min(least.w, now.w), d: Math.min(least.d, now.d) }
}

/** A typed side on the 0.5 m steps; null for no number. */
const stepped = (metres: number | undefined): number | null =>
  typeof metres === 'number' && Number.isFinite(metres) ? Math.round(metres / LOT_STEP) * LOT_STEP : null

/**
 * The lot the Lot card sets (SPEC v19 rule 4): each side rounded to the 0.5 m step and held to lotFloor..LOT_MAX; a
 * side given as no number (NaN, missing) stays as it is.
 */
export function settleLot(doc: HouseDoc, want: Partial<Lot>): Lot {
  const now = lotOf(doc)
  const floor = lotFloor(doc)
  const side = (value: number | undefined, current: number, least: number) => {
    const typed = stepped(value)
    return typed === null ? current : clampLotSide(typed, least)
  }
  return { w: side(want.w, now.w, floor.w), d: side(want.d, now.d, floor.d) }
}

/**
 * The lot a loaded v15 house gets (loading never moves an object because of the lot): a side some measured point lies
 * strictly past grows to the smallest lot's, capped at LOT_MAX. Every other side is kept as saved.
 */
export function fittedLot(doc: HouseDoc, lot: Lot): Lot {
  const reach = builtReach(doc)
  const least = minLot(doc)
  const past = (r: number, side: number) => r > side / 2 + 1e-9
  return { w: past(reach.x, lot.w) ? clampLotSide(least.w, lot.w) : lot.w, d: past(reach.z, lot.d) ? clampLotSide(least.d, lot.d) : lot.d }
}
