// v36 (SPEC v36 rules 7 and 8): what PatternFace draws, worked out: which copies are drawn whole, cut or not at all
// (judged on where their parts reach, not on the cell's box), the batches (one instanced mesh per part and sheet),
// each instance's matrix and colour, the face frame of a wall side, and the raycast that meets the layer's outer boxes.
import { Box3, Color, Euler, Matrix4, Quaternion, Ray, Vector3, type InstancedMesh, type Intersection, type Object3D, type Raycaster } from 'three'
import { bottomOf } from '../../../core/levels'
import type { CellPart, FacadeCell, FacadePattern, Side, Wall } from '../../../core/types'
import { faceFrame } from '../facadeGeometry'
import { clearOf, type FaceRect, type PatternFace } from './drivers'
import type { FaceBend } from './faceBend'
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

const DEG = Math.PI / 180
const UNIT_CORNERS = [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].flatMap((y) => [-0.5, 0.5].map((z) => new Vector3(x, y, z))))

/**
 * A cell's parts as points: every part's unit box corners placed by its matrix (cell-local, x y z in turn), and the
 * box round them in x and y. Worked out once per cell, so each copy only moves points (or, unturned, one box).
 */
interface CellPoints {
  points: Float64Array
  x0: number
  y0: number
  x1: number
  y1: number
}

function cellPoints(cell: FacadeCell): CellPoints | null {
  if (cell.parts.length === 0) return null
  const points = new Float64Array(cell.parts.length * 24)
  const matrix = new Matrix4()
  const corner = new Vector3()
  let at = 0
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const part of cell.parts) {
    partMatrix(part, matrix)
    for (const unit of UNIT_CORNERS) {
      corner.copy(unit).applyMatrix4(matrix)
      points[at++] = corner.x
      points[at++] = corner.y
      points[at++] = corner.z
      x0 = Math.min(x0, corner.x)
      y0 = Math.min(y0, corner.y)
      x1 = Math.max(x1, corner.x)
      y1 = Math.max(y1, corner.y)
    }
  }
  return { points, x0, y0, x1, y1 }
}

const _euler = new Euler()
const _turn = new Quaternion()
const _at = new Vector3()
const _size = new Vector3()
const _copy = new Matrix4()

/**
 * A copy's extent into `out` (x0, y0, x1, y1): the cell's points under the copy's matrix (the same as copyMatrix
 * makes, with no allocation). An unturned, untilted copy only scales and moves, so the cell's box is moved instead.
 */
function extentInto(cell: CellPoints, copy: Copy, out: Float64Array): void {
  const sx = copy.scale * copy.scaleX
  const sy = copy.scale * copy.scaleY
  if (copy.turn === 0 && copy.tilt === 0) {
    out[0] = copy.x + Math.min(sx * cell.x0, sx * cell.x1)
    out[2] = copy.x + Math.max(sx * cell.x0, sx * cell.x1)
    out[1] = copy.y + Math.min(sy * cell.y0, sy * cell.y1)
    out[3] = copy.y + Math.max(sy * cell.y0, sy * cell.y1)
    return
  }
  _turn.setFromEuler(_euler.set(copy.tilt * DEG, copy.turn * DEG, 0, 'YXZ'))
  const e = _copy.compose(_at.set(copy.x, copy.y, 0), _turn, _size.set(sx, sy, copy.scale)).elements
  const [ax, bx, cx, dx, ay, by, cy, dy] = [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13]]
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const { points } = cell
  for (let i = 0; i < points.length; i += 3) {
    const px = points[i]
    const py = points[i + 1]
    const pz = points[i + 2]
    const x = ax * px + bx * py + cx * pz + dx
    const y = ay * px + by * py + cy * pz + dy
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  out[0] = x0
  out[1] = y0
  out[2] = x1
  out[3] = y1
}

/**
 * A copy's drawn extent on the face (face-local x and y): the box round every part's unit box placed by the part's and
 * the copy's matrices. A part sticking out of the cell, or a copy turned or tilted, counts as far as it reaches; a box,
 * so never less than the parts' true outline. Null for a cell with no parts.
 */
export function copyExtent(cell: FacadeCell, copy: Copy): FaceRect | null {
  const points = cellPoints(cell)
  if (!points) return null
  const out = new Float64Array(4)
  extentInto(points, copy, out)
  return { x0: out[0], y0: out[1], x1: out[2], y1: out[3] }
}

/** Slack for parts flush with an edge. */
const EDGE = 1e-6
/** Whether the extent (x0, y0, x1, y1) meets a rectangle, or lies inside it. */
const meets = (e: Float64Array, b: FaceRect) => e[0] < b.x1 - EDGE && b.x0 < e[2] - EDGE && e[1] < b.y1 - EDGE && b.y0 < e[3] - EDGE
const inside = (e: Float64Array, b: FaceRect) => e[0] >= b.x0 - EDGE && e[2] <= b.x1 + EDGE && e[1] >= b.y0 - EDGE && e[3] <= b.y1 + EDGE

/**
 * The copies as drawn (SPEC v36 rule 7), from the layout's: clipping judged again on each copy's extent (copyExtent),
 * since parts may stick out of the cell and copies turn. A copy reaching above `top` (a cut wall's stub, face-local)
 * is left out, as is one reaching nowhere on the shown face (band); one meeting an opening's clear rectangle is left
 * out with "skip", and with "cut" is clipped (left out when wholly inside one); one crossing the shown face's edge is
 * clipped. So no whole copy crosses an opening or the face's edge. The rest are drawn whole. A copy is handed on as it
 * came when its clipping stands.
 */
export function drawnCopies(pattern: FacadePattern, face: PatternFace, copies: readonly Copy[], top?: number): Copy[] {
  const shown = shownRect(pattern, face)
  if (!shown) return []
  const cell = cellPoints(pattern.cell)
  if (!cell) return [...copies]
  const clears = face.openings.map(clearOf)
  const limit = top !== undefined && Number.isFinite(top) ? top : Infinity
  const skip = pattern.atOpenings === 'skip'
  const extent = new Float64Array(4)
  const drawn: Copy[] = []
  copies: for (const copy of copies) {
    extentInto(cell, copy, extent)
    if (extent[3] > limit + EDGE || !meets(extent, shown)) continue
    let met = false
    for (const clear of clears) {
      if (!meets(extent, clear)) continue
      if (skip || inside(extent, clear)) continue copies
      met = true
    }
    const clipped = met || !inside(extent, shown)
    drawn.push(copy.clipped === clipped ? copy : { ...copy, clipped })
  }
  return drawn
}

/**
 * v38 (SPEC v38 rule 1): where a copy of a bent face stands: a whole copy by the line under its centre; a cut one
 * reaching past one end of the stretch by the line at that end (FaceBend.cutPlace), so its halves meet on the line.
 */
export function copyPlace(bend: FaceBend, cell: FacadeCell, copy: Copy, target?: Matrix4): Matrix4 {
  const extent = copy.clipped ? copyExtent(cell, copy) : null
  return extent ? bend.cutPlace(copy.x, extent.x0, extent.x1, target) : bend.place(copy.x, target)
}

/** An instance's matrix: the copy's place times the part's. */
export const instanceMatrix = (copy: Copy, part: CellPart, gap: number, target = new Matrix4()): Matrix4 =>
  copyMatrix(copy, gap, target).multiply(partMatrix(part))

/** Writes a batch's matrices and colours into its mesh; v38: on a bent face each copy placed by `bend` first. */
export function fillBatch(mesh: InstancedMesh, batch: Batch, gap: number, bend?: FaceBend): void {
  const part = partMatrix(batch.part)
  const matrix = new Matrix4()
  const placed = new Matrix4()
  const color = new Color()
  batch.copies.forEach((copy, i) => {
    copyMatrix(copy, gap, matrix).multiply(part)
    mesh.setMatrixAt(i, bend ? bend.place(copy.x, placed).multiply(matrix) : matrix)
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

/** v38: an outer box that rays meet, with where it stands when its face is bent (face-local round its middle → the mesh's). */
export type RayBox = OuterBox & { place?: Matrix4 }

const _alongA = new Vector3()
const _alongB = new Vector3()

/**
 * v38 (SPEC v38 rule 2): a bent face's outer boxes broken at its line's nodes (the bend's breaks), each piece flat and
 * placed at its middle. Flat pieces leave a wedge between them on the outside of the turn; each piece reaches into its
 * neighbour's far enough to close it (its depth times the half-turn's tangent, and a millimetre), so no ray slips through.
 */
export function bentBoxes(boxes: readonly OuterBox[], bend: FaceBend): RayBox[] {
  return boxes.flatMap((box) => {
    const edges = [box.x0, ...bend.breaks(box.x0, box.x1), box.x1]
    const pieces = edges.slice(1).map((x1, i) => ({ ...box, x0: edges[i], x1, place: bend.place((edges[i] + x1) / 2) }))
    const reach = Math.abs(box.back ?? 0) + Math.abs(box.depth)
    for (let i = 1; i < pieces.length; i++) {
      const turn = _alongA.setFromMatrixColumn(pieces[i - 1].place, 0).angleTo(_alongB.setFromMatrixColumn(pieces[i].place, 0))
      const pad = reach * Math.tan(turn / 2) + 0.001
      pieces[i - 1].x1 += pad
      pieces[i].x0 -= pad
    }
    return pieces
  })
}

const _placed = new Matrix4()
const _flatRay = new Ray()

/**
 * A raycast that meets the layer's outer boxes (face-local, under the mesh's own frame, or v38 a bent face's box under
 * its own place) instead of its triangles. The hit's face normal is the met box face's, in object space as a mesh's own
 * hits give theirs (v38: turned by the box's place).
 */
export function boxRaycast(boxes: readonly RayBox[]) {
  return function raycast(this: Object3D, raycaster: Raycaster, intersects: Intersection[]): void {
    _inverse.copy(this.matrixWorld).invert()
    _flatRay.copy(raycaster.ray).applyMatrix4(_inverse)
    for (const b of boxes) {
      const world = b.place ? _placed.multiplyMatrices(this.matrixWorld, b.place) : this.matrixWorld
      if (b.place) _ray.copy(raycaster.ray).applyMatrix4(_inverse.copy(world).invert())
      else _ray.copy(_flatRay)
      _box.min.set(b.x0, b.y0, b.back ?? 0)
      _box.max.set(b.x1, b.y1, b.depth)
      if (!_ray.intersectBox(_box, _point)) continue
      const point = _point.clone().applyMatrix4(world)
      const distance = raycaster.ray.origin.distanceTo(point)
      if (distance < raycaster.near || distance > raycaster.far) continue
      const normal = boxNormal(_box, _point)
      if (b.place) normal.transformDirection(b.place)
      intersects.push({ distance, point, object: this, face: { a: 0, b: 0, c: 0, normal, materialIndex: 0 }, faceIndex: 0 })
    }
  }
}

/** A wall side's frame: face-local (x along from the wall's start, y up from its bottom, z out of the face) → the wall's level. */
export function wallFaceMatrix(wall: Wall, side: Side): Matrix4 {
  const { origin, along, out } = faceFrame(wall, side)
  return new Matrix4().makeBasis(new Vector3(along.x, 0, along.z), new Vector3(0, 1, 0), new Vector3(out.x, 0, out.z)).setPosition(origin.x, bottomOf(wall), origin.z)
}
