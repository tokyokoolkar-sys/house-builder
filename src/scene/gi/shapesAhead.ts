// v55 (SPEC v55 rule 39): the shaders of parts that are not in the house yet, made while nothing waits for them. three lets go of
// a shader with the last mesh drawn with it, so going to and fro between two styles made the same three anew every time, 50 to
// 60 ms in the one frame of the pick. Bounced light's own compile ahead makes them a piece at a time between the frames, and keeps
// what it made them for (DDGISystem.compileShapes).
import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LineSegments, Mesh, type Material, type Object3D, type Texture } from 'three'

interface ShapeCompiler {
  /**
   * `inHand`: of what is in the hand, which does not wait for Bounced light to be on (SPEC v57 rule 56). Tells false where nothing could
   * be made now, and it has to be asked for again.
   */
  compileShapes(root: Group, inHand?: boolean): Promise<boolean | void>
  /** Has the light wait for more of what is in the hand until the way out handed back is called, where it is being turned on. */
  holdForHand?(): () => void
}

let compiler: ShapeCompiler | null = null

/** what each thing that is drawn now and then does as soon as something makes shaders ahead (whenAhead) */
const waiting = new Set<() => void>()

/** Bounced light's system while it is there (DDGI.tsx), else the plain one (PlainAhead.tsx); neither on WebGL. */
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
  // A line's dashes are no property of its own, but its shader's.
  const { dashed = false } = material as Material & { dashed?: boolean }
  return Object.entries({ ...material, dashed })
    .filter(([name]) => !/^_|^(uuid|name|version|userData|opacity)$/.test(name))
    .map(([name, value]: [string, unknown]) => {
      // All that counts of an amount is whether there is any; the numbers that name a setting go on from there.
      if (typeof value === 'number') return [name, value > 0 && value <= 1 ? 'some' : value]
      if (value === null || typeof value !== 'object') return [name, String(value)]
      return [name, (value as Texture).isTexture ? textureSort(value as Texture) : 'object']
    })
}

/** The sort of thing this mesh is to the renderer: one shader serves all of a sort, with an index or without. */
export function meshSort(mesh: Mesh, material = mesh.material as Material): string {
  const attributes = Object.entries(mesh.geometry.attributes).map(([name, { itemSize, normalized }]) => [name, itemSize, normalized])
  return JSON.stringify([attributes.sort(), mesh.type === 'LineSegments' ? 'lines' : mesh instanceof InstancedMesh, mesh instanceof InstancedMesh && mesh.instanceColor !== null, mesh.receiveShadow, materialSort(material)])
}

/** A mesh of the same sort with next to nothing in it, which nobody lets go of when the thing it stands for goes. */
function standIn(mesh: Mesh, material: Material, sort: string): Mesh {
  // A tool's line: its points are laid out in a way of their own, and its material goes with it (LineGPU).
  if (mesh.geometry instanceof InstancedBufferGeometry) {
    const line = mesh.clone(false)
    line.geometry = mesh.geometry.clone()
    line.material = material.clone()
    line.frustumCulled = false
    line.userData = { shapeKey: sort }
    return line
  }
  const geometry = new BufferGeometry()
  for (const [name, { itemSize, normalized, array }] of Object.entries(mesh.geometry.attributes)) {
    const Kind = array.constructor as new (length: number) => typeof array
    geometry.setAttribute(name, new BufferAttribute(new Kind(3 * itemSize), itemSize, normalized))
  }
  const copy = mesh instanceof InstancedMesh ? new InstancedMesh(geometry, material, 1) : new (mesh instanceof LineSegments ? LineSegments : Mesh)(geometry, material) as Mesh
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
      if (!(object instanceof Mesh || object instanceof LineSegments)) return
      const mesh = object as Mesh
      // One of several finishes (a roof's slopes and its ends) is drawn once for each.
      for (const material of [mesh.material].flat()) {
        if (!material.visible) continue
        const sort = meshSort(mesh, material)
        if (!found.has(sort)) found.set(sort, standIn(mesh, material, sort))
      }
    })
  return [...found.values()]
}

const NOTHING_HELD = () => undefined
/** Whatever else is about to make shaders waits for what is in the hand, until the way out handed back is called. */
export const holdForHand = (): (() => void) => compiler?.holdForHand?.() ?? NOTHING_HELD

/** Makes the shaders of these and all under them, or keeps those they have for when they are gone. */
export const shadersFor = async (...roots: readonly Object3D[]): Promise<void> => void (await shadersOf(standInsFor(...roots)))

/**
 * The same for stand-ins that are there already (standInsFor); `inHand` as a compiler takes it. False if they have to be asked for again.
 * With nothing that makes any there is nothing to ask: whoever waits hears when that comes back (whenAhead).
 */
export async function shadersOf(standIns: readonly Mesh[], inHand = false): Promise<boolean> {
  if (!compiler) return true
  const group = new Group()
  group.children.push(...standIns)
  return (await compiler.compileShapes(group, inHand)) !== false
}
