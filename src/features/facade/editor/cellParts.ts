// v36 (SPEC v36 rule 13): saved cells, the cell editor's parts list. Kept in this browser (shared by every house, as
// saved parts are), never in the house file; placing one replaces the open pattern's cell in one undo step.
import { create } from 'zustand'
import { defaultPattern, patternLimits } from '../../../core/facadePattern'
import { isColorRef } from '../../../core/finishes'
import { useUI } from '../../../core/ui'
import type { CellPart, FacadeCell } from '../../../core/types'
import type { CellEditorTarget } from '../editorStore'
import { editCell, MATERIAL_NATURAL, outlineCloses } from './cellEdit'

export const CELLS_KEY = 'house-builder:cells'

export interface SavedCell {
  name: string
  cell: FacadeCell
  /** when it was saved, ms since 1970 */
  saved: number
}

export const CELLS_NOT_KEPT = 'The browser did not keep the cell: it is here until the page is closed'

/** This browser's storage, when there is one (tests and private windows may have none). */
const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const finite = (...values: unknown[]) => values.every((v) => typeof v === 'number' && Number.isFinite(v))

/** A stored part that has every field a part needs; its kind and numbers are judged after, by patternLimits. */
function isPartShape(value: unknown): boolean {
  if (!isRecord(value) || typeof value.kind !== 'string' || !isRecord(value.material)) return false
  if (!finite(value.x, value.y, value.z, value.sx, value.sy, value.sz, value.pitch, value.yaw, value.roll)) return false
  if (typeof value.material.kind !== 'string' || typeof value.material.color !== 'string') return false
  if (value.outline !== undefined && !(Array.isArray(value.outline) && value.outline.every((p) => isRecord(p) && finite(p.x, p.z)))) return false
  return value.holes === undefined || (isRecord(value.holes) && typeof value.holes.shape === 'string' && finite(value.holes.pitch, value.holes.open))
}

/** A colour that is no colour becomes the material's own. */
const coloured = (part: CellPart): CellPart =>
  isColorRef(part.material.color) ? part : { ...part, material: { ...part.material, color: MATERIAL_NATURAL[part.material.kind] ?? MATERIAL_NATURAL.brick } }
/** A prism whose outline does not close is no part. */
const closes = (part: CellPart) => part.kind !== 'prism' || outlineCloses(part.outline ?? [])

/**
 * A stored cell held in its limits, or null when it is not one. Parts that cannot be parts are dropped, as a save drops
 * them: a prism whose outline crosses itself among them (before the cap is applied, so it takes no other part's place).
 */
export function cellOf(value: unknown): FacadeCell | null {
  if (!isRecord(value) || !finite(value.w, value.h, value.d) || !Array.isArray(value.parts)) return null
  const parts = (value.parts.filter(isPartShape) as CellPart[]).map(coloured).filter(closes)
  const cell = patternLimits({ ...defaultPattern(), cell: { w: value.w as number, h: value.h as number, d: value.d as number, parts } }).cell
  // The limits pull outline points in; one pulled into a crossing goes too.
  return { ...cell, parts: cell.parts.filter(closes) }
}

function savedOf(value: unknown): SavedCell | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !finite(value.saved)) return null
  const cell = cellOf(value.cell)
  return cell && { name: value.name, cell, saved: value.saved as number }
}

/** The cells as stored; none when there are none or what is there is not a list. */
export function readCells(from: Storage | null = storage()): SavedCell[] {
  try {
    const value: unknown = JSON.parse(from?.getItem(CELLS_KEY) ?? '[]')
    return Array.isArray(value) ? value.flatMap((one) => savedOf(one) ?? []) : []
  } catch {
    return []
  }
}

export const useSavedCells = create<{ cells: SavedCell[] }>()(() => ({ cells: readCells() }))

/** The list kept here and in the browser; a storage that throws (full, or refused) keeps it here and says so. */
function keep(cells: SavedCell[]): boolean {
  useSavedCells.setState({ cells })
  try {
    storage()?.setItem(CELLS_KEY, JSON.stringify(cells))
    return true
  } catch {
    useUI.getState().toast(CELLS_NOT_KEPT)
    return false
  }
}

/** "Cell N", the lowest N no saved cell is called. */
export function nextCellName(cells: readonly Pick<SavedCell, 'name'>[] = useSavedCells.getState().cells): string {
  const taken = new Set(cells.map((one) => one.name))
  let n = 1
  while (taken.has(`Cell ${n}`)) n++
  return `Cell ${n}`
}

/** Saves a copy of the cell under a name (a blank one becomes "Cell N"); false when the browser did not keep it. */
export function saveCell(name: string, cell: FacadeCell): boolean {
  const saved: SavedCell = { name: name.trim() || nextCellName(), cell: structuredClone(cell), saved: Date.now() }
  return keep([...useSavedCells.getState().cells, saved])
}

export function deleteCell(index: number): void {
  const { cells } = useSavedCells.getState()
  if (index >= 0 && index < cells.length) keep(cells.filter((_, i) => i !== index))
}

/** Replaces the target's cell with a saved one, one undo step ("Place cell: Fin"). */
export function placeCell(target: CellEditorTarget, index: number): boolean {
  const saved = useSavedCells.getState().cells[index]
  return saved ? editCell(target, `Place cell: ${saved.name}`, () => structuredClone(saved.cell)) : false
}
