// v19: a railing's boxes as instances (SPEC v15 rule 7, v19 rule 7). Boxes of one part, shape and size share one
// geometry laid in metres, each placed by its own matrix: a 240 m fence round a big lot stays a handful of meshes. Pure
// three.js, so the meshes, the tool's ghost and the timing test all build the same thing.
import { BoxGeometry, BufferGeometry, Euler, ExtrudeGeometry, InstancedMesh, Matrix4, Quaternion, Shape, Vector3 } from 'three'
import { metricUVs } from '../finishes/uv'
import type { RailingBox } from './railingGeometry'

const MATRIX = new Matrix4()
const QUAT = new Quaternion()
const EULER = new Euler()
const POS = new Vector3()
const UNIT = new Vector3(1, 1, 1)

/** The boxes of one part that share a shape and a size: one InstancedMesh. */
export interface SizedGroup {
  key: string
  shape?: RailingBox['shape']
  length: number
  height: number
  thickness: number
  boxes: RailingBox[]
}

export function groupBySize(boxes: readonly RailingBox[]): SizedGroup[] {
  const groups = new Map<string, SizedGroup>()
  for (const b of boxes) {
    const size = [b.length, b.height, b.thickness].map((v) => v.toFixed(6)).join('|')
    const key = b.shape ? `${b.shape}|${size}` : size
    const group = groups.get(key) ?? { key, length: b.length, height: b.height, thickness: b.thickness, boxes: [], ...(b.shape ? { shape: b.shape } : {}) }
    group.boxes.push(b)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** A gable the size of a box: its base across the box's length at the bottom, its point at the top middle. */
function pointGeometry(length: number, height: number, thickness: number): BufferGeometry {
  const shape = new Shape()
  shape.moveTo(-length / 2, -height / 2)
  shape.lineTo(length / 2, -height / 2)
  shape.lineTo(0, height / 2)
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  geometry.translate(0, 0, -thickness / 2)
  return geometry
}

/** The one geometry a group's instances share, centred as its boxes are, laid in metres for a textured finish. */
export function groupGeometry(group: Pick<SizedGroup, 'shape' | 'length' | 'height' | 'thickness'>): BufferGeometry {
  const { length, height, thickness } = group
  return metricUVs(group.shape === 'point' ? pointGeometry(length, height, thickness) : new BoxGeometry(length, height, thickness))
}

/** Each box's matrix, turned by its yaw and standing on `base` (the railing's foot, metres above the ground). */
export function placeInstances(mesh: InstancedMesh, boxes: readonly RailingBox[], base: number): void {
  boxes.forEach((b, i) => {
    QUAT.setFromEuler(EULER.set(0, b.yaw, 0))
    POS.set(b.x, base + b.y, b.z)
    mesh.setMatrixAt(i, MATRIX.compose(POS, QUAT, UNIT))
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
}
