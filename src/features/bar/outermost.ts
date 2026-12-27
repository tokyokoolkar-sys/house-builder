// v55 (SPEC v55 rule 37): what a thing takes up on screen is told by its outermost points, whatever way it is looked at: a box
// round a stair that turns has a corner far out in the air. Found after a change only (BarTracker).
import { InstancedMesh, Matrix4, Vector3, type Mesh } from 'three'

/** To every side, edge and corner of a cube: 26 ways. */
const WAYS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new Vector3(x, y, z)))).filter((way) => way.lengthSq() > 0)
/** No more points than this are asked of one mesh: of the thousands of a turned baluster every so many will do. */
const MOST = 2000

const point = new Vector3()
const place = new Matrix4()

/** The furthest point of these meshes each way, in the world; none when they have no points. */
export function outermost(meshes: readonly Mesh[]): Vector3[] {
  const reach = WAYS.map(() => -Infinity)
  const found = WAYS.map(() => new Vector3())
  const ask = () =>
    WAYS.forEach((way, i) => {
      const far = point.dot(way)
      if (far <= reach[i]) return
      reach[i] = far
      found[i].copy(point)
    })
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position')
    if (!position) continue
    mesh.updateWorldMatrix(true, false)
    const copies = mesh instanceof InstancedMesh ? mesh.count : 1
    const step = Math.max(1, Math.ceil(position.count / Math.max(24, MOST / copies)))
    for (let copy = 0; copy < copies; copy++) {
      if (mesh instanceof InstancedMesh) mesh.getMatrixAt(copy, place)
      for (let i = 0; i < position.count; i += step) {
        point.fromBufferAttribute(position, i)
        if (mesh instanceof InstancedMesh) point.applyMatrix4(place)
        point.applyMatrix4(mesh.matrixWorld)
        ask()
      }
    }
  }
  return found.filter((_, i) => reach[i] > -Infinity)
}
