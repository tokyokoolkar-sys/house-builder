// The column rules that need no three.js: where a column can stand, and how far its handles and cards can move it.
import {
  COLUMN_HEIGHT_MAX,
  COLUMN_HEIGHT_MIN,
  COLUMN_WIDTH_MAX,
  COLUMN_WIDTH_MIN,
  WALL_CUT_HEIGHT,
} from '../../core/constants'
import { bottomOf } from '../../core/levels'
import { clampToLot } from '../../core/lot'
import { shapeStep, snapToGrid } from '../../core/snap'
import { columnRoom, putBase, standingBase } from '../../core/standing'
import type { ColumnSettings } from '../../core/ui'
import type { Column, CutawayMode, HouseDoc, Id, Vec2 } from '../../core/types'
import { finishesThatFit } from '../catalog/catalogRules'
import { snapPlanPoint } from '../snapping'
import { columnSnapTargets } from './columnSnap'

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
export const clampColumnHeight = (height: number, max = COLUMN_HEIGHT_MAX) => clamp(height, COLUMN_HEIGHT_MIN, max)

/**
 * The tallest this column may be. v13: one standing on a platform stops at its level's wall top (SPEC v13 rule 10);
 * one on the floor keeps the old limit.
 */
export function columnHeightMax(doc: HouseDoc, column: Pick<Column, 'levelId' | 'base'>): number {
  const base = bottomOf(column)
  return base > 0 ? Math.max(COLUMN_HEIGHT_MIN, Math.min(COLUMN_HEIGHT_MAX, columnRoom(doc, column, base))) : COLUMN_HEIGHT_MAX
}

/** One card step up (+1) or down (-1); a step past a limit stays on the limit. */
export function stepColumnWidth(width: number, direction: 1 | -1): number {
  return clampColumnWidth(roundTo(width + direction * COLUMN_WIDTH_STEP, COLUMN_WIDTH_STEP))
}

export function stepColumnHeight(height: number, direction: 1 | -1, max = COLUMN_HEIGHT_MAX): number {
  return clampColumnHeight(roundTo(height + direction * COLUMN_HEIGHT_STEP, COLUMN_HEIGHT_STEP), max)
}

/** What a column's snap needs from the pointer (SPEC v11 Q2f). */
export interface ColumnSnap {
  /** snap reach in metres at the point (useSnapRadius or eventSnapRadius) */
  radius: number
  /** the height of the plane the column stands on, for the marker */
  y: number
  ctrlKey?: boolean
}

/**
 * A column's spot on its level, `width` across: a wall end holds its centre, a wall face one side flush, a corner
 * both (columnSnapTargets), else the shape grid. A column never splits a wall.
 */
export function snapColumnPoint(point: Vec2, doc: HouseDoc, levelId: Id, width: number, snap: ColumnSnap): Vec2 {
  return clampToLot(
    doc,
    snapPlanPoint({
      point,
      y: snap.y,
      levelId,
      radius: snap.radius,
      ctrlKey: snap.ctrlKey,
      targets: columnSnapTargets(doc, levelId, width),
      grid: (p) => snapToGrid(p, shapeStep()),
    }),
  )
}

/**
 * Where a column placed at `at` stands and how tall it is (SPEC v13 rule 10): on the highest platform under its
 * centre, shortened so that its top stays under its level's wall top (no lower than the shortest column).
 */
export function placedColumn(doc: HouseDoc, levelId: Id, at: Vec2, height: number): { base: number; height: number } {
  const base = standingBase(doc, levelId, at)
  if (base === 0) return { base, height }
  return { base, height: Math.max(COLUMN_HEIGHT_MIN, Math.min(height, columnRoom(doc, { levelId }, base))) }
}

/** The column a click there places, whole: the ghost draws it, so what one sees is what comes. */
export function columnToPlace(doc: HouseDoc, levelId: Id, at: Vec2, { section, width, height, finish }: ColumnSettings, id: Id): Column {
  const fitted = placedColumn(doc, levelId, at, height)
  const column: Column = { id, levelId, at, section, width, height: fitted.height, finish: structuredClone(finishesThatFit(doc, { finish }).finish) }
  putBase(column, fitted.base)
  return column
}

/**
 * The width a width arrow asks for once pulled `along` metres out from the side face: a column is symmetric,
 * so the centre stays and each side moves, and the width grows by twice the pull.
 */
export const widthAlong = (start: number, along: number): number => start + 2 * along

/**
 * How tall a column is drawn. Under the down cutaway the active level's columns are cut
 * like its walls, but never grown: a column shorter than the cut stays its own height.
 * Columns on other levels stay whole.
 */
export function visibleHeight(height: number, cutaway: CutawayMode, isActive: boolean): number {
  return cutaway === 'down' && isActive ? Math.min(height, WALL_CUT_HEIGHT) : height
}
