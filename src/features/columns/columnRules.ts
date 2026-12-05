// The column rules that need no three.js: where a column can stand, and how far its handles and cards can move it.
import {
  COLUMN_HEIGHT_MAX,
  COLUMN_HEIGHT_MIN,
  COLUMN_WIDTH_MAX,
  COLUMN_WIDTH_MIN,
  SHAPE_GRID_STEP,
  WALL_CUT_HEIGHT,
} from '../../core/constants'
import { snapToGrid, snapToPoints, clampToLot } from '../../core/snap'
import type { CutawayMode, HouseDoc, Id, Vec2 } from '../../core/types'

const COLUMN_WIDTH_STEP = 0.05
const COLUMN_HEIGHT_STEP = 0.1

/**
 * Rounds to a step and drops the float noise that stepping leaves behind
 * (0.1 + 0.2 is not 0.3 in binary), so a stepped value compares equal to a typed one.
 */
function roundTo(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(6))
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const clampColumnWidth = (width: number) => clamp(width, COLUMN_WIDTH_MIN, COLUMN_WIDTH_MAX)
export const clampColumnHeight = (height: number) => clamp(height, COLUMN_HEIGHT_MIN, COLUMN_HEIGHT_MAX)

/** One card step up (+1) or down (-1); a step past a limit stays on the limit. */
export function stepColumnWidth(width: number, direction: 1 | -1): number {
  return clampColumnWidth(roundTo(width + direction * COLUMN_WIDTH_STEP, COLUMN_WIDTH_STEP))
}

export function stepColumnHeight(height: number, direction: 1 | -1): number {
  return clampColumnHeight(roundTo(height + direction * COLUMN_HEIGHT_STEP, COLUMN_HEIGHT_STEP))
}

/**
 * A column's spot on its level: the nearest end of a wall on that level within the snap
 * radius, else the shape grid. Walls are the only things a column snaps to; it never splits them.
 */
export function snapColumnPoint(point: Vec2, doc: HouseDoc, levelId: Id): Vec2 {
  const ends = Object.values(doc.walls)
    .filter((wall) => wall.levelId === levelId)
    .flatMap((wall) => [wall.a, wall.b])
  const onWallEnd = snapToPoints(point, ends)
  return clampToLot(onWallEnd ?? snapToGrid(point, SHAPE_GRID_STEP))
}

/** The height a vertical drag reads: the height of the pointer on the drag plane. */
export const heightFromDrag = (y: number): number => clampColumnHeight(roundTo(y, COLUMN_HEIGHT_STEP))

/** The width a horizontal drag reads: twice the pointer's distance from the column's centre. */
export const widthFromDrag = (distance: number): number => clampColumnWidth(roundTo(2 * distance, COLUMN_WIDTH_STEP))

/**
 * How tall a column is drawn. Under the down cutaway the active level's columns are cut
 * like its walls, but never grown: a column shorter than the cut stays its own height.
 * Columns on other levels stay whole.
 */
export function visibleHeight(height: number, cutaway: CutawayMode, isActive: boolean): number {
  return cutaway === 'down' && isActive ? Math.min(height, WALL_CUT_HEIGHT) : height
}
