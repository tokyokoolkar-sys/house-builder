// v36 (SPEC v36 rules 7 and 8): what PatternFace draws, worked out: which copies are drawn whole, cut or not at all
// (judged on where their parts reach, not on the cell's box), the batches (one instanced mesh per part and sheet),
// each instance's matrix and colour, the face frame of a wall side, and the raycast that meets the layer's outer boxes.
import { Box3, Color, Matrix4, Ray, Vector3, type InstancedMesh, type Intersection, type Object3D, type Raycaster } from 'three'
import { bottomOf } from '../../../core/levels'
import type { CellPart, FacadeCell, FacadePattern, Side, Wall } from '../../../core/types'
import { faceFrame } from '../facadeGeometry'
import { clearOf, type FaceRect, type PatternFace } from './drivers'
import { shownRect, type OuterBox } from './outerBoxes'
import { copyMatrix, partMatrix } from './partGeometry'
import { shadedColor, sheetOf, type Sheet } from './patternMaterials'
import type { Copy } from './placeCopies'

/** One instanced draw: a part, its sheet (a panel's copies are drawn by open-ratio bin), and the copies drawn whole. */
export interface Batch {
  part: CellPart
  /** the part's place in the cell */
  index: number
  sheet: Sheet | null
  copies: Copy[]
}

/** A sheet's name, the same for sheets drawn alike. */
export const sheetName = (sheet: Sheet | null) => (!sheet ? 'solid' : sheet.kind === 'mesh' ? 'mesh' : `${sheet.shape}:${sheet.pitch}:${sheet.open}`)

/** The whole (unclipped) copies of each part, one batch per part and sheet, in the cell's part order. */
export function batchesOf(cell: FacadeCell, copies: readonly Copy[]): Batch[] {
  const whole = copies.filter((copy) => !copy.clipped)
  return cell.parts.flatMap((part, index) => {
    const bySheet = new Map<string, Batch>()
    for (const copy of whole) {
      const sheet = sheetOf(part, copy.open)
      const name = sheetName(sheet)
      let batch = bySheet.get(name)
      if (!batch) bySheet.set(name, (batch = { part, index, sheet, copies: [] }))
      batch.copies.push(copy)
    }
    return [...bySheet.values()]
  })
}

const UNIT = new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5))
const _copy = new Matrix4()
const _part = new Matrix4()
const _placed = new Box3()

/**
 * A copy's drawn extent on the face (face-local x and y): the box round every part's unit box placed by the part's and
 * the copy's matrices. A part sticking out of the cell, or a copy turned or tilted, counts as far as it reaches; a box,
 * so never less than the parts' true outline. Null for a cell with no parts.
 */
export function copyExtent(cell: FacadeCell, copy: Copy): FaceRect | null {
  if (cell.parts.length === 0) return null
  const all = new Box3()
  copyMatrix(copy, 0, _copy)
  for (const part of cell.parts) all.union(_placed.copy(UNIT).applyMatrix4(_part.multiplyMatrices(_copy, partMatrix(part, _part))))
  return { x0: all.min.x, y0: all.min.y, x1: all.max.x, y1: all.max.y }
}

/** Slack for parts flush with an edge. */
const EDGE = 1e-6
const meets = (a: FaceRect, b: FaceRect) => a.x0 < b.x1 - EDGE && b.x0 < a.x1 - EDGE && a.y0 < b.y1 - EDGE && b.y0 < a.y1 - EDGE
const inside = (a: FaceRect, b: FaceRect) => a.x0 >= b.x0 - EDGE && a.x1 <= b.x1 + EDGE && a.y0 >= b.y0 - EDGE && a.y1 <= b.y1 + EDGE

/**
 * The copies as drawn (SPEC v36 rule 7), from the layout's: clipping judged again on each copy's extent (copyExtent),
 * since parts may stick out of the cell and copies turn. A copy reaching above `top` (a cut wall's stub, face-local)
 * is left out, as is one reaching nowhere on the shown face (band); one meeting an opening's clear rectangle is left
 * out with "skip", and with "cut" is clipped (left out when wholly inside one); one crossing the shown face's edge is
 * clipped. So no whole copy crosses an opening or the face's edge. The rest are drawn whole.
 */
export function drawnCopies(pattern: FacadePattern, face: PatternFace, copies: readonly Copy[], top?: number): Copy[] {
  const shown = shownRect(pattern, face)
  if (!shown) return []
  const clears = face.openings.map(clearOf)
  const limit = top !== undefined && Number.isFinite(top) ? top : Infinity
  const drawn: Copy[] = []
  for (const copy of copies) {
    const extent = copyExtent(pattern.cell, copy)
    if (!extent) {
      drawn.push(copy)
      continue
    }
    if (extent.y1 > limit + EDGE || !meets(extent, shown)) continue
    const met = clears.filter((clear) => meets(extent, clear))
    if (met.length > 0 && (pattern.atOpenings === 'skip' || met.some((clear) => inside(extent, clear)))) continue
    drawn.push({ ...copy, clipped: met.length > 0 || !inside(extent, shown) })
  }
  return drawn
}

/** An instance's matrix: the copy's place times the part's. */
export const instanceMatrix = (copy: Copy, part: CellPart, gap: number, target = new Matrix4()): Matrix4 =>
  copyMatrix(copy, gap, target).multiply(partMatrix(part))

/** Writes a batch's matrices and colours into its mesh. */
export function fillBatch(mesh: InstancedMesh, batch: Batch, gap: number): void {
  const part = partMatrix(batch.part)
  const matrix = new Matrix4()
  const color = new Color()
  batch.copies.forEach((copy, i) => {
    mesh.setMatrixAt(i, copyMatrix(copy, gap, matrix).multiply(part))
    mesh.setColorAt(i, shadedColor(batch.part.material.color, copy.shade, color))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
}

const _inverse = new Matrix4()
const _ray = new Ray()
const _box = new Box3()
const _point = new Vector3()

/** The outward normal (object space) of the box's face a point on it lies on. */
function boxNormal(box: Box3, point: Vector3): Vector3 {
  const distances = [point.x - box.min.x, box.max.x - point.x, point.y - box.min.y, box.max.y - point.y, point.z - box.min.z, box.max.z - point.z].map(Math.abs)
  const side = distances.indexOf(Math.min(...distances))
  const normal = new Vector3()
  normal.setComponent(side >> 1, side % 2 ? 1 : -1)
  return normal
}

/**
 * A raycast that meets the layer's outer boxes (face-local, under the mesh's own frame) instead of its triangles. The
 * hit's face normal is the met box face's, in object space as a mesh's own hits give theirs.
 */
export function boxRaycast(boxes: readonly OuterBox[]) {
  return function raycast(this: Object3D, raycaster: Raycaster, intersects: Intersection[]): void {
    _inverse.copy(this.matrixWorld).invert()
    _ray.copy(raycaster.ray).applyMatrix4(_inverse)
    for (const b of boxes) {
      _box.min.set(b.x0, b.y0, 0)
      _box.max.set(b.x1, b.y1, b.depth)
      if (!_ray.intersectBox(_box, _point)) continue
      const point = _point.clone().applyMatrix4(this.matrixWorld)
      const distance = raycaster.ray.origin.distanceTo(point)
      if (distance < raycaster.near || distance > raycaster.far) continue
      intersects.push({ distance, point, object: this, face: { a: 0, b: 0, c: 0, normal: boxNormal(_box, _point), materialIndex: 0 }, faceIndex: 0 })
    }
  }
}

/** A wall side's frame: face-local (x along from the wall's start, y up from its bottom, z out of the face) → the wall's level. */
export function wallFaceMatrix(wall: Wall, side: Side): Matrix4 {
  const { origin, along, out } = faceFrame(wall, side)
  return new Matrix4().makeBasis(new Vector3(along.x, 0, along.z), new Vector3(0, 1, 0), new Vector3(out.x, 0, out.z)).setPosition(origin.x, bottomOf(wall), origin.z)
}
