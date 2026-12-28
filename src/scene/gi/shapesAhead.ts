// v55 (SPEC v55 rule 39): the shaders of parts that are not in the house yet, made while nothing waits for them. three lets go of
// a shader with the last mesh drawn with it, so going to and fro between two styles made the same three anew every time, 50 to
// 60 ms in the one frame of the pick. Bounced light's own compile ahead makes them a piece at a time between the frames, and keeps
// what it made them for (DDGISystem.compileShapes).
import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, Mesh, type Material, type Object3D, type Texture } from 'three'

interface ShapeCompiler {
  compileShapes(root: Group): Promise<void>
}

let compiler: ShapeCompiler | null = null

/** what each thing that is drawn now and then does as soon as something makes shaders ahead (whenAhead) */
const waiting = new Set<() => void>()

/** Bounced light's system, while it is there (DDGI.tsx). */
export function setAheadCompiler(given: ShapeCompiler | null): void {
  compiler = given
  if (given) waiting.forEach((make) => make())
}

/** v56: calls `make` once anything makes shaders ahead: now, if it does, and each time it comes back. Hands back the way out. */
export function whenAhead(make: () => void): () => void {
  waiting.add(make)
  if (compiler) make()
  return () => void waiting.delete(make)
}

/** Whether anything makes them ahead now. */
export const makesAhead = (): boolean => compiler !== null

const textureSort = ({ mapping, channel, magFilter, minFilter, wrapS, wrapT }: Texture) => [mapping, channel, magFilter, minFilter, wrapS, wrapT]

/**
 * What of a material makes another shader of it, or rather more than that: three's own key (RenderObject.getMaterialCacheKey) is not
 * to be had from outside. A colour or a roughness makes none, so a stair painted in twenty colours leaves one stand-in and not twenty.
 */
function materialSort(material: Material): unknown[] {
  return Object.entries(material)
    .filter(([name]) => !/^_|^(uuid|name|version|userData|opacity)$/.test(name))
    .map(([name, value]: [string, unknown]) => {
      // All that counts of an amount is whether there is any; the numbers that name a setting go on from there.
      if (typeof value === 'number') return [name, value > 0 && value <= 1 ? 'some' : value]
      if (value === null || typeof value !== 'object') return [name, String(value)]
      return [name, (value as Texture).isTexture ? textureSort(value as Texture) : 'object']
    })
}

/** The sort of thing this mesh is to the renderer: one shader serves all of a sort, with an index or without. */
export function meshSort(mesh: Mesh): string {
  const attributes = Object.entries(mesh.geometry.attributes).map(([name, { itemSize, normalized }]) => [name, itemSize, normalized])
  return JSON.stringify([attributes.sort(), mesh instanceof InstancedMesh, mesh instanceof InstancedMesh && mesh.instanceColor !== null, mesh.receiveShadow, materialSort(mesh.material as Material)])
}

/** A mesh of the same sort with next to nothing in it, which nobody lets go of when the thing it stands for goes. */
function standIn(mesh: Mesh, sort: string): Mesh {
  const geometry = new BufferGeometry()
  for (const [name, { itemSize, normalized }] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, new BufferAttribute(new Float32Array(3 * itemSize), itemSize, normalized))
  const copy = mesh instanceof InstancedMesh ? new InstancedMesh(geometry, mesh.material, 1) : new Mesh(geometry, mesh.material)
  if (copy instanceof InstancedMesh && (mesh as InstancedMesh).instanceColor) copy.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
  copy.receiveShadow = mesh.receiveShadow
  copy.frustumCulled = false
  copy.userData = { shapeKey: sort }
  return copy
}

/** One stand-in for each sort of mesh that is drawn of these and all under them. */
export function standInsFor(...roots: readonly Object3D[]): Mesh[] {
  const found = new Map<string, Mesh>()
  for (const root of roots)
    root.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material) || !(object.material as Material).visible) return
      const sort = meshSort(object)
      if (!found.has(sort)) found.set(sort, standIn(object, sort))
    })
  return [...found.values()]
}

/** Makes the shaders of these and all under them, or keeps those they have for when they are gone. */
export async function shadersFor(...roots: readonly Object3D[]): Promise<void> {
  if (!compiler) return
  const group = new Group()
  group.children.push(...standInsFor(...roots))
  await compiler.compileShapes(group)
}
