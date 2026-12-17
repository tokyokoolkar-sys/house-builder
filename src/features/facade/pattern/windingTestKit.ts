// v38 Part B review: how many of a mesh's triangles three would cull the wrong way. three turns a mesh's front faces
// round only when the mesh's own world matrix is mirrored (determinant < 0, WebGLRenderer and the WebGPU backend alike);
// an instance's mirror is never seen. So a triangle shows its front when its world winding agrees with its world normal,
// unless the mesh's own matrix is mirrored, where it must disagree. Test helper: plain numbers.
import { InstancedMesh, Matrix3, Matrix4, Vector3, type BufferGeometry, type Mesh } from 'three'

/** The share (0..1) of the geometry's triangles, placed by `objectWorld` · `instance`, that face the wrong way. */
export function wrongWay(geometry: BufferGeometry, objectWorld: Matrix4, instance?: Matrix4): number {
  const total = instance ? objectWorld.clone().multiply(instance) : objectWorld
  const turned = objectWorld.determinant() < 0
  const normals = new Matrix3().getNormalMatrix(total)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const at = (i: number) => (index ? index.getX(i) : i)
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  let [wrong, triangles] = [0, 0]
  for (let i = 0; i + 2 < count; i += 3) {
    a.fromBufferAttribute(position, at(i)).applyMatrix4(total)
    b.fromBufferAttribute(position, at(i + 1)).applyMatrix4(total)
    c.fromBufferAttribute(position, at(i + 2)).applyMatrix4(total)
    const winding = b.sub(a).cross(c.sub(a))
    if (winding.lengthSq() < 1e-20) continue
    n.fromBufferAttribute(normal, at(i)).applyMatrix3(normals)
    triangles++
    if (winding.dot(n) > 0 === turned) wrong++
  }
  return triangles ? wrong / triangles : 0
}

/** The worst share over a mesh: an instanced one's first, middle and last instances, or a plain one as it stands. */
export function meshWrongWay(mesh: Mesh): number {
  mesh.updateMatrixWorld(true)
  if (!(mesh instanceof InstancedMesh)) return wrongWay(mesh.geometry, mesh.matrixWorld)
  const m = new Matrix4()
  return Math.max(
    0,
    ...[0, mesh.count >> 1, mesh.count - 1].filter((i) => i >= 0 && i < mesh.count).map((i) => {
      mesh.getMatrixAt(i, m)
      return wrongWay(mesh.geometry, mesh.matrixWorld, m)
    }),
  )
}
