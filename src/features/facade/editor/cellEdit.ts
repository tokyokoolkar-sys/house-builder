// v36 (SPEC v36 rule 13): the cell editor's edit actions. Each takes a cell and gives the cell after the edit, or null
// when the edit is refused (a part past the cap, an outline that crosses itself); they are pure. editCell applies one to
// the editor's target as one undo step of the house.
import { CELL_PARTS_MAX, FACADE_PATTERN as L } from '../../../core/constants'
import { patternLimits } from '../../../core/facadePattern'
import { rememberCustom } from '../../../core/finishes'
import { isSimplePolygon, segmentsIntersect } from '../../../core/geometry'
import { useHouse } from '../../../core/store'
import type { CellPart, CellPartKind, ColorRef, FacadeCell, FacadeMaterial, FacadeMaterialKind, FacadePattern, HouseDoc, Vec2 } from '../../../core/types'
import type { CellEditorTarget } from '../editorStore'

/** The fields of a part the gizmo and the typed numbers set: its centre, its sizes and its three angles. */
export type PartField = 'x' | 'y' | 'z' | 'sx' | 'sy' | 'sz' | 'pitch' | 'yaw' | 'roll'
export type PartPatch = Partial<Pick<CellPart, PartField>>

const LENGTHS = ['x', 'y', 'z', 'sx', 'sy', 'sz'] as const
const ANGLES = ['pitch', 'yaw', 'roll'] as const
const SIZES = new Set<PartField>(['sx', 'sy', 'sz'])

/** Metres to the millimetre, and -0 made 0. */
export const mm = (metres: number) => Math.round(metres * 1000) / 1000 + 0
const clamp = (value: number, range: { min: number; max: number }) => Math.min(range.max, Math.max(range.min, value))
/** Degrees to the whole degree, in (-180, 180]. */
export const wholeDegrees = (degrees: number) => {
  const turned = Math.round(degrees) % 360
  return (turned > 180 ? turned - 360 : turned <= -180 ? turned + 360 : turned) + 0
}

/** Each material's own colour (the presets' where they name one). */
export const MATERIAL_NATURAL: Record<FacadeMaterialKind, ColorRef> = {
  brick: '#b5603c',
  terracotta: '#c46a3c',
  corten: '#8a4a2a',
  aluminium: '#b9bec4',
  timber: '#9a6b43',
  grc: '#d8d3c8',
  concrete: '#a9a59c',
  painted: '#e8e4da',
  glass: '#dfe9ef',
}

/** The pattern the editor is open on, or null when it is gone: the wall or screen deleted, or its layer no pattern. */
export function patternAt(doc: HouseDoc, target: CellEditorTarget): FacadePattern | null {
  const layer =
    target.kind === 'wall'
      ? doc.walls[target.wallId]?.facade?.[target.side]
      : doc.railings[target.railingId]?.kind === 'screen'
        ? doc.railings[target.railingId].facade
        : undefined
  return layer?.kind === 'pattern' && layer.pattern ? layer.pattern : null
}

/** A copy of the cell with one part replaced. */
const withPart = (cell: FacadeCell, index: number, part: CellPart): FacadeCell => ({
  ...cell,
  parts: cell.parts.map((one, i) => (i === index ? part : one)),
})
const has = (cell: FacadeCell, index: number) => Number.isInteger(index) && index >= 0 && index < cell.parts.length

/**
 * A part's centre, sizes or angles set: lengths to the millimetre (sizes at least 5 mm), angles to the whole degree.
 * The fields left out keep their values exactly.
 */
export function setPart(cell: FacadeCell, index: number, patch: PartPatch): FacadeCell | null {
  if (!has(cell, index)) return null
  const part = { ...cell.parts[index] }
  for (const key of LENGTHS) {
    const value = patch[key]
    if (value === undefined || !Number.isFinite(value)) continue
    part[key] = mm(clamp(value, SIZES.has(key) ? L.partSize : L.partOffset))
  }
  for (const key of ANGLES) {
    const value = patch[key]
    if (value !== undefined && Number.isFinite(value)) part[key] = wholeDegrees(value)
  }
  return withPart(cell, index, part)
}

/** A new part of a kind, sized to the cell: most kinds 60 % of it, a sheet (panel, mesh) 90 % and 5 mm thick. */
export function newPart(cell: FacadeCell, kind: CellPartKind): CellPart {
  const size = (fraction: number, of: number) => mm(clamp(of * fraction, L.partSize))
  const sheet = kind === 'panel' || kind === 'mesh'
  const first = cell.parts[0]?.material
  const material: FacadeMaterial = sheet
    ? { kind: 'aluminium', color: MATERIAL_NATURAL.aluminium }
    : first
      ? { ...first }
      : { kind: 'brick', color: MATERIAL_NATURAL.brick }
  const round = kind === 'cylinder' ? size(0.6, Math.min(cell.w, cell.d)) : 0
  const part: CellPart = {
    kind,
    x: 0,
    y: 0,
    z: mm(cell.d / 2),
    sx: round || size(sheet ? 0.9 : 0.6, cell.w),
    sy: size(sheet ? 0.9 : 0.6, cell.h),
    sz: round || (sheet ? L.partSize.min : size(0.6, cell.d)),
    pitch: 0,
    yaw: 0,
    roll: 0,
    material,
  }
  if (kind === 'prism') {
    // A triangle pointing up until an outline is drawn.
    const [w, h] = [part.sx / 2, part.sy / 2]
    part.outline = [
      { x: mm(-w), z: mm(-h) },
      { x: mm(w), z: mm(-h) },
      { x: 0, z: mm(h) },
    ]
  }
  if (kind === 'panel') part.holes = { shape: 'round', pitch: L.holePitch.default, open: L.holeOpen.default }
  return part
}

/** The cell with a new part at the end, and its index; null at CELL_PARTS_MAX. */
export function addPart(cell: FacadeCell, kind: CellPartKind): { cell: FacadeCell; index: number } | null {
  if (cell.parts.length >= CELL_PARTS_MAX) return null
  return { cell: { ...cell, parts: [...cell.parts, newPart(cell, kind)] }, index: cell.parts.length }
}

export function deletePart(cell: FacadeCell, index: number): FacadeCell | null {
  if (!has(cell, index)) return null
  return { ...cell, parts: cell.parts.filter((_, i) => i !== index) }
}

/** How far a duplicate sits from its original, along the face, so both show. */
export const DUPLICATE_SHIFT = 0.02

/** The cell with a copy of a part just after it, DUPLICATE_SHIFT along; null at CELL_PARTS_MAX. */
export function duplicatePart(cell: FacadeCell, index: number): { cell: FacadeCell; index: number } | null {
  if (!has(cell, index) || cell.parts.length >= CELL_PARTS_MAX) return null
  const copy = structuredClone(cell.parts[index])
  copy.x = mm(clamp(copy.x + DUPLICATE_SHIFT, L.partOffset))
  const parts = [...cell.parts]
  parts.splice(index + 1, 0, copy)
  return { cell: { ...cell, parts }, index: index + 1 }
}

/** The cell's box resized, to the millimetre and within its limits; its parts stay exactly where they are. */
export function setCellSize(cell: FacadeCell, size: Partial<Pick<FacadeCell, 'w' | 'h' | 'd'>>): FacadeCell {
  const next = { ...cell }
  if (size.w !== undefined && Number.isFinite(size.w)) next.w = mm(clamp(size.w, L.cellW))
  if (size.h !== undefined && Number.isFinite(size.h)) next.h = mm(clamp(size.h, L.cellH))
  if (size.d !== undefined && Number.isFinite(size.d)) next.d = mm(clamp(size.d, L.cellD))
  return next
}

/** A part's material kind; a colour that was the old kind's own becomes the new kind's (a chosen colour is kept). */
export function setMaterialKind(cell: FacadeCell, index: number, kind: FacadeMaterialKind): FacadeCell | null {
  if (!has(cell, index)) return null
  const part = cell.parts[index]
  const natural = part.material.color === MATERIAL_NATURAL[part.material.kind]
  return withPart(cell, index, { ...part, material: { kind, color: natural ? MATERIAL_NATURAL[kind] : part.material.color } })
}

export function setMaterialColor(cell: FacadeCell, index: number, color: ColorRef): FacadeCell | null {
  if (!has(cell, index)) return null
  const part = cell.parts[index]
  return withPart(cell, index, { ...part, material: { ...part.material, color } })
}

/** A panel's holes changed (pitch to the millimetre, open to the hundredth); null for a part that is no panel. */
export function setHoles(cell: FacadeCell, index: number, patch: Partial<NonNullable<CellPart['holes']>>): FacadeCell | null {
  if (!has(cell, index) || cell.parts[index].kind !== 'panel') return null
  const part = cell.parts[index]
  const holes = { shape: 'round' as const, pitch: L.holePitch.default, open: L.holeOpen.default, ...part.holes }
  if (patch.shape) holes.shape = patch.shape === 'square' ? 'square' : 'round'
  if (patch.pitch !== undefined && Number.isFinite(patch.pitch)) holes.pitch = mm(clamp(patch.pitch, L.holePitch))
  if (patch.open !== undefined && Number.isFinite(patch.open)) holes.open = Math.round(clamp(patch.open, L.holeOpen) * 100) / 100
  return withPart(cell, index, { ...part, holes })
}

// ---------- a prism's outline ----------

/** Why a point cannot be added to an outline being drawn: it would make an edge cross an earlier one, or sit on the last point. */
export function pointRefused(points: readonly Vec2[], next: Vec2): 'crossing' | 'same' | null {
  const last = points.at(-1)
  if (!last) return null
  if (Math.hypot(next.x - last.x, next.z - last.z) < 0.0005) return 'same'
  // The new edge shares its start with the last edge; every edge before that must stay clear of it.
  for (let i = 0; i + 2 < points.length; i++) if (segmentsIntersect(points[i], points[i + 1], last, next)) return 'crossing'
  // Nor may it run back along the last edge.
  if (points.length >= 2) {
    const before = points[points.length - 2]
    const cross = (last.x - before.x) * (next.z - last.z) - (last.z - before.z) * (next.x - last.x)
    const dot = (last.x - before.x) * (next.x - last.x) + (last.z - before.z) * (next.z - last.z)
    if (Math.abs(cross) < 1e-12 && dot < 0) return 'crossing'
  }
  return null
}

const isPoint = (p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.z)

/** Whether the points close into an outline: at least 3, all numbers, with area, no edge crossing another. */
export const outlineCloses = (points: readonly Vec2[]) => points.length >= 3 && points.every(isPoint) && isSimplePolygon(points)

const bounds = (points: readonly Vec2[]) => {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0 }
}

/**
 * An outline as it is stored: each point to the millimetre, round a centre on the millimetre (the middle of its box), so
 * the rounding moves no point against another. Null when what would be stored does not close.
 */
function keptOutline(points: readonly Vec2[]) {
  const onGrid = points.map((p) => ({ x: mm(p.x), z: mm(p.z) }))
  const box = bounds(onGrid)
  const [cx, cz] = [mm(box.cx), mm(box.cz)]
  const outline = onGrid.map((p) => ({ x: mm(p.x - cx), z: mm(p.z - cz) }))
  return outlineCloses(outline) ? { outline, cx, cz, w: box.w, h: box.h } : null
}

/**
 * A prism with an outline drawn on the cell's front plane (cell metres, x along, z up): the prism is centred on the
 * outline's box and sized to it, square to the face (its angles back to 0), keeping its depth and how far out it sits.
 * Its outline is kept relative to its centre. Null when the points do not close into an outline, also once kept to the
 * millimetre, or the part is no prism.
 */
export function drawnOutline(cell: FacadeCell, index: number, points: readonly Vec2[]): FacadeCell | null {
  if (!has(cell, index) || cell.parts[index].kind !== 'prism' || !outlineCloses(points)) return null
  const kept = keptOutline(points)
  if (!kept) return null
  const part: CellPart = {
    ...cell.parts[index],
    x: mm(clamp(kept.cx, L.partOffset)),
    y: mm(clamp(kept.cz, L.partOffset)),
    sx: mm(clamp(kept.w, L.partSize)),
    sy: mm(clamp(kept.h, L.partSize)),
    pitch: 0,
    yaw: 0,
    roll: 0,
    outline: kept.outline,
  }
  return outlineCloses(shownOutline(part)) ? withPart(cell, index, part) : null
}

/** Turns a part-local vector into the cell's frame (three's 'XYZ' order: roll, then yaw, then pitch). */
export function turnVector(v: { x: number; y: number; z: number }, part: Pick<CellPart, 'pitch' | 'yaw' | 'roll'>) {
  const [a, b, c] = [part.pitch, part.yaw, part.roll].map((d) => (d * Math.PI) / 180)
  const rolled = { x: v.x * Math.cos(c) - v.y * Math.sin(c), y: v.x * Math.sin(c) + v.y * Math.cos(c), z: v.z }
  const yawed = { x: rolled.x * Math.cos(b) + rolled.z * Math.sin(b), y: rolled.y, z: -rolled.x * Math.sin(b) + rolled.z * Math.cos(b) }
  return { x: yawed.x, y: yawed.y * Math.cos(a) - yawed.z * Math.sin(a), z: yawed.y * Math.sin(a) + yawed.z * Math.cos(a) }
}

/** Where each outline point shows on the prism, in its own unturned frame: the outline stretched to the prism's sizes. */
export function shownOutline(part: CellPart): Vec2[] {
  const points = part.outline ?? []
  if (points.length < 3) return []
  const box = bounds(points)
  const kx = box.w > 0 ? part.sx / box.w : 1
  const kz = box.h > 0 ? part.sy / box.h : 1
  return points.map((p) => ({ x: (p.x - box.cx) * kx, z: (p.z - box.cz) * kz }))
}

/**
 * A prism with one outline point dragged to `to` (in the prism's unturned frame, as shownOutline gives it). The other
 * points stay where they show; the prism is re-centred and resized round the new outline. Null when it would cross itself
 * (also once kept to the millimetre) or `to` is no point.
 */
export function moveOutlinePoint(cell: FacadeCell, index: number, point: number, to: Vec2): FacadeCell | null {
  if (!has(cell, index) || !isPoint(to)) return null
  const part = cell.parts[index]
  const shown = shownOutline(part)
  if (part.kind !== 'prism' || point < 0 || point >= shown.length) return null
  const moved = shown.map((p, i) => (i === point ? { x: to.x, z: to.z } : p))
  if (!outlineCloses(moved)) return null
  const kept = keptOutline(moved)
  if (!kept) return null
  const shift = turnVector({ x: kept.cx, y: kept.cz, z: 0 }, part)
  const next: CellPart = {
    ...part,
    x: mm(clamp(part.x + shift.x, L.partOffset)),
    y: mm(clamp(part.y + shift.y, L.partOffset)),
    z: mm(clamp(part.z + shift.z, L.partOffset)),
    sx: mm(clamp(kept.w, L.partSize)),
    sy: mm(clamp(kept.h, L.partSize)),
    outline: kept.outline,
  }
  return outlineCloses(shownOutline(next)) ? withPart(cell, index, next) : null
}

// ---------- one undo step ----------

/**
 * Applies an edit to the editor's target as one commit of the house, labelled (e.g. "Cell: move part"); the cell is held
 * in its limits (patternLimits). `also` changes the rest of the house in the same step (a custom colour remembered).
 * True only when a step was made: false when the target is gone, the edit is refused, it changes nothing, or the house
 * dropped the commit (it is only being viewed).
 */
export function editCell(
  target: CellEditorTarget,
  label: string,
  edit: (cell: FacadeCell) => FacadeCell | null,
  also?: (draft: HouseDoc) => void,
): boolean {
  const house = useHouse.getState()
  const pattern = patternAt(house.doc, target)
  if (!pattern) return false
  const next = edit(pattern.cell)
  if (!next) return false
  const cell = patternLimits({ ...pattern, cell: next }).cell
  house.commit(label, (draft) => {
    const kept = patternAt(draft, target)
    if (!kept) return
    kept.cell = structuredClone(cell)
    also?.(draft)
  })
  return useHouse.getState().doc !== house.doc
}

/** A part's colour, remembered among the house's custom colours as every finish's is, in the same step. */
export function editPartColor(target: CellEditorTarget, index: number, color: ColorRef): boolean {
  return editCell(
    target,
    'Cell: colour',
    (cell) => setMaterialColor(cell, index, color),
    (draft) => {
      draft.customColors = rememberCustom(draft.customColors, color)
    },
  )
}
