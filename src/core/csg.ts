// Cutting solids (SPEC v10 Q2, Q17–Q19), with manifold-3d. The library is WASM, loaded the first time a cut is
// needed. Its objects live on the WASM heap, which is never garbage-collected: every Manifold made here is
// deleted before the call returns, on every path. (Its Mesh is a plain JS object and holds no WASM memory.)
import type { Manifold, ManifoldToplevel, Mesh } from 'manifold-3d'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

let wasm: ManifoldToplevel | null = null
let loading: Promise<void> | null = null

/**
 * Loads manifold-3d once. The package finds its .wasm next to its script (new URL(..., import.meta.url)), which
 * Vite's build copies to the assets and the dev server serves, since the package is kept out of the dep optimiser.
 */
export function loadManifold(): Promise<void> {
  if (!loading) {
    loading = import('manifold-3d').then(async ({ default: Module }) => {
      const module = await Module()
      module.setup()
      wasm = module
    })
    // A load that failed (say, offline) is tried again next time.
    loading.catch(() => void (loading = null))
  }
  return loading
}

export const csgReady = (): boolean => wasm !== null

/** Corners closer than this are one vertex when a mesh is checked and handed to manifold. */
const WELD = 1e5
/** Faces meeting at more than this keep a hard edge in a cut's normals; flatter ones (a curve's facets) shade smooth. */
const CREASE_ANGLE = Math.PI / 6

/** material index → manifold original ID, reserved once each, so a cut's faces can be traced back to their group */
const originalIds = new Map<number, number>()
const materialOfId = new Map<number, number>()
/** a cut's cutters by their place in its list → original IDs, so the faces each one opens can be told apart */
const cutterIds: number[] = []
const cutterOfId = new Map<number, number>()

function originalIdFor(module: ManifoldToplevel, material: number): number {
  let id = originalIds.get(material)
  if (id === undefined) {
    id = module.Manifold.reserveIDs(1)
    originalIds.set(material, id)
    materialOfId.set(id, material)
  }
  return id
}

function cutterIdFor(module: ManifoldToplevel, index: number): number {
  while (cutterIds.length <= index) {
    const id = module.Manifold.reserveIDs(1)
    cutterOfId.set(id, cutterIds.length)
    cutterIds.push(id)
  }
  return cutterIds[index]
}

interface Input {
  mesh: Mesh
  /** why manifold would refuse it, found before it is asked (its constructor throws and leaks the half-made object) */
  problem: string | null
}

/** Each triangle's group: three's groups by index range; triangles in none are drawn with material 0. */
function triangleMaterials(geometry: BufferGeometry, triangles: number): number[] {
  const materials = new Array<number>(triangles).fill(0)
  for (const { start, count, materialIndex = 0 } of geometry.groups) {
    for (let t = Math.floor(start / 3); t < Math.min(triangles, Math.floor((start + count) / 3)); t++) materials[t] = materialIndex
  }
  return materials
}

/**
 * A three.js geometry as a manifold Mesh: position (and uv when `uv`), its triangles in one run per material,
 * and merge vectors joining corners that share a position. `material` overrides every triangle's group.
 */
function toInput(module: ManifoldToplevel, geometry: BufferGeometry, uv: boolean, runId: (material: number) => number, material?: number): Input {
  const position = geometry.getAttribute('position')
  const uvs = uv ? geometry.getAttribute('uv') : undefined
  const numProp = uv ? 5 : 3
  const vertProperties = new Float32Array(position.count * numProp)
  for (let i = 0; i < position.count; i++) {
    vertProperties.set([position.getX(i), position.getY(i), position.getZ(i)], i * numProp)
    if (uvs) vertProperties.set([uvs.getX(i), uvs.getY(i)], i * numProp + 3)
  }
  const index = geometry.getIndex()
  const corners = index ? index.count : position.count
  const corner = (i: number) => (index ? index.getX(i) : i)
  const triangles = Math.floor(corners / 3)
  const materials = material === undefined ? triangleMaterials(geometry, triangles) : new Array<number>(triangles).fill(material)

  // Triangles sorted into one run per material, lowest first.
  const order = Array.from({ length: triangles }, (_, t) => t).sort((a, b) => materials[a] - materials[b])
  const triVerts = new Uint32Array(triangles * 3)
  const runIndex: number[] = []
  const runOriginalID: number[] = []
  order.forEach((t, k) => {
    if (k === 0 || materials[t] !== materials[order[k - 1]]) {
      runIndex.push(k * 3)
      runOriginalID.push(runId(materials[t]))
    }
    triVerts.set([corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)], k * 3)
  })

  // Corners at one position are one vertex to manifold, however their uvs differ.
  const canonical = new Map<string, number>()
  const weld = new Uint32Array(position.count)
  const mergeFromVert: number[] = []
  const mergeToVert: number[] = []
  for (let i = 0; i < position.count; i++) {
    const key = `${Math.round(position.getX(i) * WELD)},${Math.round(position.getY(i) * WELD)},${Math.round(position.getZ(i) * WELD)}`
    const first = canonical.get(key)
    if (first === undefined) {
      canonical.set(key, i)
      weld[i] = i
    } else {
      weld[i] = first
      mergeFromVert.push(i)
      mergeToVert.push(first)
    }
  }
  const mesh = new module.Mesh({
    numProp,
    vertProperties,
    triVerts,
    runIndex: Uint32Array.from(runIndex),
    runOriginalID: Uint32Array.from(runOriginalID),
    mergeFromVert: Uint32Array.from(mergeFromVert),
    mergeToVert: Uint32Array.from(mergeToVert),
  })
  return { mesh, problem: closedProblem(triVerts, weld) }
}

/** Why the welded triangles are not a closed, consistently wound surface; null when they are. */
function closedProblem(triVerts: Uint32Array, weld: Uint32Array): string | null {
  if (triVerts.length === 0) return 'it has no faces'
  // Every directed edge once, and its reverse once.
  const edges = new Map<string, number>()
  for (let t = 0; t < triVerts.length; t += 3) {
    const [a, b, c] = [weld[triVerts[t]], weld[triVerts[t + 1]], weld[triVerts[t + 2]]]
    if (a === b || b === c || c === a) return 'a face has collapsed'
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = `${p}>${q}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  for (const [key, count] of edges) {
    const [p, q] = key.split('>')
    if (count !== 1 || edges.get(`${q}>${p}`) !== 1) return 'it is not closed'
  }
  return null
}

/**
 * Coordinates for the faces a cutter opened, which manifold hands back at 0 (one flat colour): metres on the
 * axis plane each face turns to most, the pairs metricUVs lays a box with, so a pattern shows inside a cut.
 * A face is one triangle of the unindexed geometry; `opened` says which.
 */
function openedFaceUVs(geometry: BufferGeometry, opened: readonly boolean[]): void {
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  opened.forEach((made, t) => {
    if (!made) return
    a.fromBufferAttribute(position, 3 * t)
    b.fromBufferAttribute(position, 3 * t + 1).sub(a)
    c.fromBufferAttribute(position, 3 * t + 2).sub(a)
    const normal = b.cross(c)
    const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    for (let i = 3 * t; i < 3 * t + 3; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
      if (ny >= nx && ny >= nz) uv.setXY(i, x, z)
      else if (nx >= nz) uv.setXY(i, z, y)
      else uv.setXY(i, x, y)
    }
  })
  uv.needsUpdate = true
}

/**
 * Three.js geometry from manifold's output: one group per material, contiguous, lowest first; creased normals.
 * Faces cutter `k` opened go in group `cutFaceGroup(k)`, with coordinates laid here unless it brought its own (`laid`).
 */
function fromMesh(mesh: Mesh, cutFaceGroup: (cutter: number) => number, laid: readonly boolean[]): BufferGeometry {
  const { numProp, vertProperties, triVerts, runIndex, runOriginalID } = mesh
  const count = vertProperties.length / numProp
  const positions = new Float32Array(count * 3)
  const uvs = numProp >= 5 ? new Float32Array(count * 2) : null
  for (let i = 0; i < count; i++) {
    positions.set(vertProperties.subarray(i * numProp, i * numProp + 3), i * 3)
    uvs?.set(vertProperties.subarray(i * numProp + 3, i * numProp + 5), i * 2)
  }
  /** per material, its triangles' corners and whether each triangle is one a cutter opened */
  const byMaterial = new Map<number, { corners: number[]; opened: boolean[] }>()
  for (let run = 0; run < runOriginalID.length; run++) {
    const cutter = cutterOfId.get(runOriginalID[run])
    // Faces a cutter made have no material of their own.
    const material = cutter !== undefined ? cutFaceGroup(cutter) : (materialOfId.get(runOriginalID[run]) ?? cutFaceGroup(0))
    const list = byMaterial.get(material) ?? { corners: [], opened: [] }
    const corners = triVerts.subarray(runIndex[run], runIndex[run + 1] ?? triVerts.length)
    list.corners.push(...corners)
    for (let i = 0; i < corners.length; i += 3) list.opened.push(cutter !== undefined && !laid[cutter])
    byMaterial.set(material, list)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  if (uvs) geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  const index: number[] = []
  const opened: boolean[] = []
  for (const material of [...byMaterial.keys()].sort((a, b) => a - b)) {
    const list = byMaterial.get(material)!
    geometry.addGroup(index.length, list.corners.length, material)
    index.push(...list.corners)
    opened.push(...list.opened)
  }
  geometry.setIndex(index)
  // Unindexed from here, triangle by triangle in the index's order, which is what `opened` follows.
  const shaded = toCreasedNormals(geometry, CREASE_ANGLE)
  if (shaded !== geometry) geometry.dispose()
  if (uvs) openedFaceUVs(shaded, opened)
  return shaded
}

export interface CutOptions {
  /** the material group faces opened by a cutter take; default 0 */
  cutFaceGroup?: number
  /** the group per cutter, by its place in the list, where cutters open faces of different looks (a wall's two sides); in place of cutFaceGroup */
  cutFaceGroups?: readonly number[]
}

/**
 * `target` with every cutter taken away, all in world space. The target's material groups are kept, and faces
 * a cutter opens take group `cutFaceGroup` (or that cutter's of `cutFaceGroups`), with coordinates in metres
 * laid from the world axes, or as the uv of a cutter marked `userData.laid` has them. An Error (never a throw) when a mesh is not a closed solid or manifold fails.
 * The result is not indexed and has normals; positions and, when the target has them, uvs.
 */
export function cutGeometry(target: BufferGeometry, cutters: readonly BufferGeometry[], options: CutOptions = {}): BufferGeometry | Error {
  const module = wasm
  if (!module) return new Error('The cut library is not loaded')
  const uv = target.getAttribute('uv') !== undefined
  const owned: Manifold[] = []
  try {
    const inputs = [
      toInput(module, target, uv, (material) => originalIdFor(module, material)),
      ...cutters.map((geometry, k) => toInput(module, geometry, uv, () => cutterIdFor(module, k), 0)),
    ]
    const bad = inputs.findIndex((input) => input.problem)
    if (bad >= 0) return new Error(`${bad === 0 ? 'The target' : `Cutter ${bad}`} is not a closed solid: ${inputs[bad].problem}`)
    for (const { mesh } of inputs) owned.push(new module.Manifold(mesh))
    const result = module.Manifold.difference(owned)
    owned.push(result)
    const status = result.status()
    if (status !== 'NoError') return new Error(`The cut failed: ${status}`)
    return fromMesh(result.getMesh(), (k) => options.cutFaceGroups?.[k] ?? options.cutFaceGroup ?? 0, cutters.map((geometry) => geometry.userData.laid === true))
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    for (const manifold of owned) manifold.delete()
  }
}

/**
 * The manifold union of closed solids, all in world space (SPEC v16 rule 17): one geometry, not indexed, with normals
 * and no uvs. An Error (never a throw) when a part is not a closed solid or manifold fails.
 */
export function unionGeometry(parts: readonly BufferGeometry[]): BufferGeometry | Error {
  const module = wasm
  if (!module) return new Error('The cut library is not loaded')
  if (parts.length === 0) return new Error('Nothing to join')
  const owned: Manifold[] = []
  try {
    const inputs = parts.map((geometry) => toInput(module, geometry, false, (material) => originalIdFor(module, material), 0))
    const bad = inputs.findIndex((input) => input.problem)
    if (bad >= 0) return new Error(`Part ${bad} is not a closed solid: ${inputs[bad].problem}`)
    for (const { mesh } of inputs) owned.push(new module.Manifold(mesh))
    const result = module.Manifold.union(owned)
    owned.push(result)
    const status = result.status()
    if (status !== 'NoError') return new Error(`The union failed: ${status}`)
    return fromMesh(result.getMesh(), () => 0, [])
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    for (const manifold of owned) manifold.delete()
  }
}

/** What manifold makes of a solid: its volume and genus (0 for a ball, 1 for a ring). An Error when it is no solid. */
export function solidInfo(geometry: BufferGeometry): { volume: number; genus: number } | Error {
  const module = wasm
  if (!module) return new Error('The cut library is not loaded')
  const input = toInput(module, geometry, false, (material) => originalIdFor(module, material))
  if (input.problem) return new Error(`Not a closed solid: ${input.problem}`)
  let manifold: Manifold | null = null
  try {
    manifold = new module.Manifold(input.mesh)
    const status = manifold.status()
    return status === 'NoError' ? { volume: manifold.volume(), genus: manifold.genus() } : new Error(status)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    manifold?.delete()
  }
}

// The cache (SPEC v10 Q18): a target's cut is kept by its content key and the very cutters it was cut by.

export const CUT_CACHE_SIZE = 256

interface Cached {
  cutters: readonly BufferGeometry[]
  /** the options it was cut with, as text */
  options: string
  result: BufferGeometry | Error
}

/** Oldest use first: a Map keeps insertion order, and a use moves its entry to the end. */
const cache = new Map<string, Cached>()

const drop = ({ result }: Cached) => void (result instanceof Error || result.dispose())

const sameCutters = (a: readonly BufferGeometry[], b: readonly BufferGeometry[]) => a.length === b.length && a.every((g, i) => g === b[i])

/**
 * cutGeometry, remembered: the same key with the same cutter objects and options gives back the same geometry
 * (or Error) without cutting again, so callers keep their cutter geometries while those do not change. At most
 * CUT_CACHE_SIZE entries; the least recently used is dropped and its geometry disposed. A geometry replaced
 * under its key (new cutters or options) is disposed too.
 */
export function cutGeometryCached(key: string, target: BufferGeometry, cutters: readonly BufferGeometry[], options: CutOptions = {}): BufferGeometry | Error {
  const asked = JSON.stringify([options.cutFaceGroup ?? 0, options.cutFaceGroups ?? []])
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    if (sameCutters(hit.cutters, cutters) && hit.options === asked) {
      cache.set(key, hit)
      return hit.result
    }
    drop(hit)
  }
  // Before the library is there, nothing is remembered: the same call works once it has loaded.
  if (!wasm) return cutGeometry(target, cutters, options)
  const entry: Cached = { cutters: [...cutters], options: asked, result: cutGeometry(target, cutters, options) }
  cache.set(key, entry)
  for (const [oldKey, old] of cache) {
    if (cache.size <= CUT_CACHE_SIZE) break
    cache.delete(oldKey)
    drop(old)
  }
  return entry.result
}
