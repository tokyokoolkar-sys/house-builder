// v36 (SPEC v36 rules 7 and 8): what PatternFace draws, worked out: the batches (one instanced mesh per part and
// sheet), each instance's matrix and colour, the copies under a cut wall's top, the face frame of a wall side, and the
// raycast that meets the layer's outer boxes.
import { Box3, Color, Matrix4, Ray, Vector3, type InstancedMesh, type Intersection, type Object3D, type Raycaster } from 'three'
import { bottomOf } from '../../../core/levels'
import type { CellPart, FacadeCell, Side, Wall } from '../../../core/types'
import { faceFrame } from '../facadeGeometry'
import type { OuterBox } from './outerBoxes'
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

/** The copies whose box stays under `top` (face-local); all of them without one. */
export function copiesUnder(cell: FacadeCell, copies: Copy[], top: number | undefined): Copy[] {
  if (top === undefined || !Number.isFinite(top)) return copies
  return copies.filter((copy) => copy.y + (cell.h * copy.scaleY * copy.scale) / 2 <= top + 1e-9)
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
const FRONT = new Vector3(0, 0, 1)

/** A raycast that meets the layer's outer boxes (face-local, under the mesh's own frame) instead of its triangles. */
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
      intersects.push({ distance, point, object: this, face: { a: 0, b: 0, c: 0, normal: FRONT.clone(), materialIndex: 0 }, faceIndex: 0 })
    }
  }
}

/** A wall side's frame: face-local (x along from the wall's start, y up from its bottom, z out of the face) → the wall's level. */
export function wallFaceMatrix(wall: Wall, side: Side): Matrix4 {
  const { origin, along, out } = faceFrame(wall, side)
  return new Matrix4().makeBasis(new Vector3(along.x, 0, along.z), new Vector3(0, 1, 0), new Vector3(out.x, 0, out.z)).setPosition(origin.x, bottomOf(wall), origin.z)
}
