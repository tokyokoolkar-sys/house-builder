// v55 (SPEC v55 rule 37): what a thing takes up on screen is told by its outermost points, whatever way it is looked at: a box
// round a stair that turns has a corner far out in the air. Found after a change only (BarTracker).
import { InstancedMesh, Matrix4, Vector3, type Mesh } from 'three'

/** To every side, edge and corner of a cube: 26 ways, x, y and z of each after the other. */
const WAYS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((way) => way.some(Boolean)).flat()
/** No more points than this are asked of one mesh: of the thousands of a turned baluster every so many will do. */
const MOST = 2000

const point = new Vector3()
const place = new Matrix4()

/** The furthest point of these meshes each way, in the world; none when they have no points. */
export function outermost(meshes: readonly Mesh[]): Vector3[] {
  // Plain numbers in one row: this is asked in the frame of a change, for tens of thousands of points and ways.
  const reach = new Float64Array(WAYS.length / 3).fill(-Infinity)
  const found = new Float64Array(WAYS.length)
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position')
    if (!position) continue
    mesh.updateWorldMatrix(true, false)
    const copies = mesh instanceof InstancedMesh ? mesh.count : 1
    const step = Math.max(1, Math.ceil(position.count / Math.max(24, MOST / copies)))
    for (let copy = 0; copy < copies; copy++) {
      if (mesh instanceof InstancedMesh) {
        mesh.getMatrixAt(copy, place)
        place.premultiply(mesh.matrixWorld)
      } else place.copy(mesh.matrixWorld)
      for (let i = 0; i < position.count; i += step) {
        const { x, y, z } = point.fromBufferAttribute(position, i).applyMatrix4(place)
        for (let way = 0, k = 0; way < reach.length; way++, k += 3) {
          const far = x * WAYS[k] + y * WAYS[k + 1] + z * WAYS[k + 2]
          if (far <= reach[way]) continue
          reach[way] = far
          found[k] = x
          found[k + 1] = y
          found[k + 2] = z
        }
      }
    }
  }
  return Array.from(reach, (far, way) => (far > -Infinity ? [new Vector3().fromArray(found, way * 3)] : [])).flat()
}
