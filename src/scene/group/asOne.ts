// v57 (SPEC v57 rule 8): the solids of what waits, put together. They keep their shape and their places beside one another while they wait, so
// they are drawn as one mesh for each material, whatever the number of walls, frames and leaves: a slide moves a few meshes, not hundreds.
import { BufferAttribute, BufferGeometry, Matrix4, Sphere, type Material, type Mesh, type Object3D } from 'three'

export interface Solid {
  geometry: BufferGeometry
  material: Material | Material[]
  /** its place in the parent of those asked for */
  at: Matrix4
}

const isMesh = (object: Object3D): object is Mesh<BufferGeometry, Material | Material[]> => (object as Mesh).isMesh === true
/** Lines are drawn as instances of a strip, whose own points are no place in the house. */
const isSolid = (geometry: BufferGeometry) => geometry.hasAttribute('position') && !('isInstancedBufferGeometry' in geometry)
const cornersOf = (geometry: BufferGeometry) => (geometry.index ?? geometry.getAttribute('position')).count

/** Every solid under these, before a frame has worked out where they stand. */
export function solidsUnder(roots: readonly Object3D[]): Solid[] {
  const found: Solid[] = []
  const walk = (object: Object3D, parent: Matrix4) => {
    if (object.matrixAutoUpdate) object.updateMatrix()
    const at = new Matrix4().multiplyMatrices(parent, object.matrix)
    if (isMesh(object) && isSolid(object.geometry)) found.push({ geometry: object.geometry, material: object.material, at })
    for (const child of object.children) walk(child, at)
  }
  for (const root of roots) walk(root, new Matrix4())
  return found
}

interface Run {
  solid: Solid
  /** which of its corners, as they are drawn */
  start: number
  count: number
}

/** The corners of these runs as one geometry; `bare`: their places alone. */
function joined(runs: readonly Run[], bare = false): BufferGeometry {
  const count = runs.reduce((sum, run) => sum + run.count, 0)
  const [positions, normals, uvs] = [new Float32Array(count * 3), new Float32Array(bare ? 0 : count * 3), new Float32Array(bare ? 0 : count * 2)]
  let to = 0
  for (const { solid, start, count: own } of runs) {
    const { geometry, at } = solid
    const e = at.elements
    const { index } = geometry
    const position = geometry.getAttribute('position')
    const normal = bare ? undefined : geometry.getAttribute('normal')
    const uv = bare ? undefined : geometry.getAttribute('uv')
    for (let i = start; i < start + own; i++, to++) {
      const from = index ? index.getX(i) : i
      const [x, y, z] = [position.getX(from), position.getY(from), position.getZ(from)]
      positions[to * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]
      positions[to * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
      positions[to * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
      // Turned, never stretched, so a normal turns as its solid does.
      if (normal) {
        const [nx, ny, nz] = [normal.getX(from), normal.getY(from), normal.getZ(from)]
        normals[to * 3] = e[0] * nx + e[4] * ny + e[8] * nz
        normals[to * 3 + 1] = e[1] * nx + e[5] * ny + e[9] * nz
        normals[to * 3 + 2] = e[2] * nx + e[6] * ny + e[10] * nz
      }
      if (uv) {
        uvs[to * 2] = uv.getX(from)
        uvs[to * 2 + 1] = uv.getY(from)
      }
    }
  }
  const made = new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3))
  return bare ? made : made.setAttribute('normal', new BufferAttribute(normals, 3)).setAttribute('uv', new BufferAttribute(uvs, 2))
}

/** The triangles of these geometries and of these solids as one, for their depth, with the sphere around them all. */
export function oneSolid(made: readonly BufferGeometry[], solids: readonly Solid[]): BufferGeometry {
  const rest = joined(solids.map((solid) => ({ solid, start: 0, count: cornersOf(solid.geometry) })), true)
  const lists = [...made, rest].map((geometry) => geometry.getAttribute('position').array)
  const positions = new Float32Array(lists.reduce((sum, { length }) => sum + length, 0))
  let to = 0
  for (const list of lists) {
    positions.set(list, to)
    to += list.length
  }
  const all = new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3))
  all.computeBoundingBox()
  all.boundingSphere = all.boundingBox!.getBoundingSphere(new Sphere())
  return all
}

/** One geometry for each material they wear. */
export function byMaterial(solids: readonly Solid[]): Map<Material, BufferGeometry> {
  const runs = new Map<Material, Run[]>()
  const add = (material: Material | undefined, run: Run) => {
    if (material) runs.set(material, [...(runs.get(material) ?? []), run])
  }
  for (const solid of solids) {
    const { geometry, material } = solid
    if (!Array.isArray(material)) add(material, { solid, start: 0, count: cornersOf(geometry) })
    else for (const { start, count, materialIndex = 0 } of geometry.groups) add(material[materialIndex], { solid, start, count: Math.min(count, cornersOf(geometry) - start) })
  }
  return new Map([...runs].map(([material, own]) => [material, joined(own)]))
}
