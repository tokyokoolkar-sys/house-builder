// v29 DDGI stage 1 (SPEC v29; dev only, behind ?ddgi=1 with the New look on WebGPU): the probe volume over the house,
// kept current every frame. It owns the BVH of what the rays see (giSource), the probes' maps and the compute passes
// (ddgiKernels), and the volume (DDGIVolume). Once the probes are ready (built and blended for a while) it swaps the
// lit materials' environment node for one that takes its diffuse light from the probes and dims its reflections indoors
// (ddgiEnvironment), and turns the hemisphere fill off. Turning it off puts all of that back as v28 had it.
import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
  type Texture,
} from 'three'
import { storage } from 'three/tsl'
import { StorageBufferAttribute, StructTypeNode, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { BYTES_PER_NODE, UINT32_PER_NODE } from 'three-mesh-bvh/src/core/Constants.js'
import { ClusteredBVH } from 'three-mesh-bvh/src/webgpu/ClusteredBVH.js'
import { getSampleTrianglePointFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getSampleTrianglePointFn.js'
import { getVertexFn, getVertexPositionFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getVertexFn.js'
import {
  appendBVHData,
  appendBVHSubtree,
  appendGeometryData,
  appendIndexData,
  getAttributeLayout,
  getMaxNodeDepth,
  getSubtreeNodeCount,
  GPU_BYTES_PER_NODE,
} from 'three-mesh-bvh/src/webgpu/utils/packBVHBufferUtils.js'
import { BVH_STACK_DEPTH, BVHComputeData, bvhNodeStruct, objectRecordStruct } from 'three-mesh-bvh/webgpu'
import { surfaceAlbedo } from './albedo'
import { houseBounds } from '../sky/sunLight'
import {
  blendDistanceKernel,
  blendIrradianceKernel,
  copyKernel,
  MAX_PROBES,
  passCounts,
  ProbeMaps,
  traceKernel,
  volumeUniforms,
  type VolumeUniforms,
} from './ddgiKernels'
import { DDGIVolume } from './DDGIVolume'
import { ddgiMaterialClasses } from './ddgiEnvironment'
import { giMeshes, meshKinds, meshSignature } from './giSource'
import { probeLayout, sameLayout, type ProbeLayout } from './probeLayout'

/**
 * The blend, by time rather than by frame: each frame a texel keeps h = exp(-dt / tau) of what it had, dt the real time
 * since the last frame, so the probes settle in the same time at 20 FPS as at 120 (stage 1b's fixed 0.97 a frame took
 * six times longer at 20 FPS). tau is TAU_FAST_S for FAST_WINDOW_MS after a reset or a rebuild, then TAU_SLOW_S. The
 * values were chosen with headless runs (stage 1c report):
 * - fast: an edit's light must be within 1 of 255 a second after the edit, and the rebuild lands 0.2-0.3 s after it.
 *   Light bounces: each frame's rays read last frame's probes, so a room's light settles about 1 / (1 - albedo),
 *   some three times, slower than tau. Closing a window (the room goes dark, where sRGB magnifies the last of it) took
 *   2.3-3.4 s at 0.08; at 0.03, with the rays below, 0.80 s at 20 FPS and 0.6 s at 120 FPS after the edit.
 * - window: long enough for that bounced light to settle at 20 FPS (16 frames of 0.81 each, after the bounce).
 * - slow: the idle shimmer. 0.97 a frame at 120 Hz is a tau of 0.27 s; at 20 FPS that tau shimmered 4.4 times as
 *   much from frame to frame. At 1 s it is 0.3 times stage 1b's at 120 FPS and 1.6 times at 20 FPS; whatever changes
 *   the light at rest (an edit, the sun, a repaint, the environment's turn) resets to the fast tau instead of waiting.
 */
const TAU_FAST_S = 0.03
const TAU_SLOW_S = 1.0
const FAST_WINDOW_MS = 800
/** a frame longer than this (a stall, a hidden tab) blends as if it were this long, so one frame does not wipe the maps */
const MAX_DT_S = 0.25
/**
 * during the fast window the probes trace this many times their rays: the quick blend keeps little history, and with 64
 * rays its flicker pushed the view out of 1 of its final value late into the window (2 was not enough at 20 FPS).
 * It costs about 2.3 times the probes' GPU time while the window lasts (measured headless).
 */
const FAST_RAY_FACTOR = 4
/**
 * the scene is checked for changes this often (ms): an edit is first seen up to this late, which counts against the
 * one second an edit has to show (a check is about 1.3 ms on the 40-room house)
 */
const CHECK_MS = 50
/**
 * an edit is rebuilt only once what the rays see has stayed the same this long (ms): a drag changes it every frame (or
 * every grid step), and a rebuild per step would stall every one of them. The rebuild starts 200-250 ms after the edit
 * (stage 1b's 300 ms, checked every 100 ms, gave 300-400).
 */
const SETTLE_MS = 200
/** a rebuild builds the changed geometries' BVHs in slices of about this long (ms), the frames drawing in between */
const SLICE_MS = 8
/** a buffer that must grow is made this much larger than it needs, so the next edit seldom grows it again */
const HEADROOM = 1.5
/** a sun that turns further than this (degrees) resets the probes */
const SUN_RESET_DEGREES = 0.5
/** a sun whose colour or strength changes by more than this share resets the probes */
const SUN_RESET_CHANGE = 0.01
export const DEFAULT_RAYS = 64
const MAX_RAYS = 256
/** a missed ray reads the environment map at this roughness (blurred a little, so few rays do not speckle) */
const SKY_ROUGHNESS = 0.5
/** a distance map keeps distances up to this many times the diagonal of a probe cell */
const MAX_DISTANCE_CELLS = 1.5

/** The dev hook the orchestrator measures with (window.__ddgi). */
export interface DDGIHook {
  readonly probes: number
  readonly counts: [number, number, number]
  readonly spacing: [number, number, number]
  readonly raysPerProbe: number
  setRaysPerProbe(n: number): void
  reset(): void
  readonly frames: number
  readonly resets: number
  readonly bvhBuilds: number
  readonly lastBvhMs: number
  readonly giMeshCount: number
  /** traced meshes counted by kind (giSource's giTag: nearest name or scenery mark, geometry type, shadows) */
  meshKinds(): Record<string, number>
  readonly enabled: boolean
  setEnabled(on: boolean): void
  /** extra knobs for tuning, not part of the brief's list */
  readonly skyIntensity: number
  setSkyIntensity(value: number): void
  readonly lastError: string | null
  /** the longest the last rebuild held the main thread in one go (ms): the library's packing, or one slice */
  readonly lastBvhBlockMs: number
  readonly reflectionOcclusion: boolean
  setReflectionOcclusion(on: boolean): void
  /** the trace kernels built so far: it stays the same across rebuilds unless a buffer had to grow */
  readonly traceBuilds: number
  /** an edit seen and waiting for the scene to settle */
  readonly rebuildPending: boolean
  /** the materials take the probes: after the first build and a fast window of blending (until then v28 draws) */
  readonly engaged: boolean
  /** the blend's time constants (s) and how long the fast one lasts after a reset or rebuild (ms); see TAU_FAST_S */
  readonly tauFast: number
  readonly tauSlow: number
  readonly fastWindowMs: number
  setBlendTimes(times: { tauFast?: number; tauSlow?: number; fastWindowMs?: number }): void
  /** a fixed frame time (ms) for the blend instead of the measured one, e.g. 50 to blend as at 20 FPS; null: measured */
  setDtOverride(ms: number | null): void
  /** the hysteresis the last traced frame blended with */
  readonly lastHysteresis: number
  /** how many times its rays a probe traces during the fast window (1 turns the extra rays off) */
  readonly fastRayFactor: number
  setFastRayFactor(factor: number): void
}

type Range = { start: number; count: number; vertexStart: number; vertexCount: number }
type PlainMesh = Mesh & { isBatchedMesh?: boolean; isSkinnedMesh?: boolean }
type StorageKey = 'nodes' | 'objects' | 'geometry'

const STORAGE_KEYS: StorageKey[] = ['nodes', 'objects', 'geometry']
/** each buffer as the library declares it (BVHComputeData.update), so the kept ones read the same in WGSL */
const STORAGE_TYPES: Record<StorageKey, unknown> = { nodes: bvhNodeStruct, objects: objectRecordStruct, geometry: 'uint' }
const STORAGE_NAMES: Record<StorageKey, string> = { nodes: 'bvh_nodes', objects: 'bvh_objects', geometry: 'bvh_geometry' }

const isPlainMesh = (mesh: PlainMesh) =>
  mesh.isMesh && !mesh.isBatchedMesh && !mesh.isSkinnedMesh && !mesh.morphTargetInfluences && !mesh.geometry.boundsTree

/** A geometry's data versions: geometry edited in place keeps its object, and these tell. */
const geometryVersion = (geometry: BufferGeometry) =>
  `${(geometry.attributes.position as { version?: number }).version ?? 0}:${geometry.index?.version ?? 0}`

const _record = new Matrix4()
/** thrown inside GIBVH's update when a later update or dispose has replaced it */
const SUPERSEDED = Symbol('superseded')
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

type BVHRoots = { _roots: ArrayBuffer[]; indirect?: boolean }
type GeometryData = { index: number; bvh: BVHRoots; range: Range; indexOffset: number; attributesOffset: number }
type Subtree = { data: GeometryData; root: number; node: number; size: number; base: number }
type RecordInfo = { object: Object3D; instanceId: number; compositeId: number; group: number; objectIndex: number }

/** what BVHComputeData keeps privately and GIBVH's packing sets as the library's update would */
interface PackedState {
  bvh: unknown
  _packedObjects: { object: Object3D; instanceId: number; group: number; data: GeometryData | null; primitiveRange: null }[]
  _updateId: number
  _getTransformMap(bvh: ClusteredBVH): Map<string, RecordInfo>
}

const _inverse = new Matrix4()

/**
 * BVHComputeData for a scene that is edited while it is traced. Three changes from the library:
 * - its update (`update` below) is the library's (BVHComputeData.update in three-mesh-bvh 0.10.1, pinned), done in
 *   slices: the changed geometries' BVHs, the cluster tree, then the geometry and node packing, yielding to the page
 *   whenever a slice has run SLICE_MS, and the buffers swapped in one step at the end. One update in one go held the
 *   main thread for about 55 ms on the 40-room house even when one wall had changed; its longest piece is now the
 *   cluster tree (about 25 ms). Each geometry's BVH is kept across updates (the library clears its own cache).
 * - the packed data goes into buffers it keeps (with headroom), and the storage members always point at those, so the
 *   compiled trace kernel stays bound to the same GPU buffers and need not be built again after an edit (the library
 *   makes new buffers on every update, and its proxies resolve when a kernel is built). `generation` counts the times
 *   a kept buffer had to grow, which does mean a new kernel.
 * - only the meshes giMeshes chose are traced: the library packs a mesh's children with it, so any child it was not
 *   given is written as hidden (see writeObjectRecord).
 */
class GIBVH extends BVHComputeData {
  private readonly built = new WeakMap<BufferGeometry, { bvh: MeshBVH; version: string }>()
  private readonly kept: Partial<Record<StorageKey, { attribute: StorageBufferAttribute; node: unknown }>> = {}
  allowed = new Set<Object3D>()
  generation = 0
  /** set after the first update: until then there is nothing to trace */
  ready = false
  /** the longest the last update ran without yielding (ms) */
  longestSlice = 0
  private recordLength = 0
  private views: { buffer: ArrayBuffer; f32: Float32Array; u32: Uint32Array } | null = null

  override getBVH(object: Object3D, instanceId: number, range: Range) {
    const mesh = object as PlainMesh
    if (!isPlainMesh(mesh)) return super.getBVH(object, instanceId, range)
    const geometry = mesh.geometry
    range.start = 0
    range.count = geometry.index ? geometry.index.count : geometry.attributes.position.count
    range.vertexStart = 0
    range.vertexCount = geometry.attributes.position.count
    const version = geometryVersion(geometry)
    let entry = this.built.get(geometry)
    // update() builds these first, in slices. A geometry new or changed during one of its pauses is built here, in the
    // cluster tree's one call, rather than traced stale; update() then packs exactly the BVH returned here.
    if (!entry || entry.version !== version) {
      entry = { bvh: new MeshBVH(geometry, { strategy: SAH }), version }
      this.built.set(geometry, entry)
    }
    return entry.bvh
  }

  /** The library's update, done as `refresh` does it. */
  override async update(): Promise<void> {
    await this.refresh()
  }

  /**
   * The library's update, in slices (see the class comment). Resolves true once the new data is in the kept buffers,
   * false when it was superseded (a later update, or dispose, which bumps the update id) and wrote nothing.
   */
  async refresh(): Promise<boolean> {
    const state = this as unknown as PackedState
    const updateId = ++state._updateId
    try {
      await this.sliced(state, updateId)
      return true
    } catch (error) {
      if (error === SUPERSEDED) return false
      throw error
    } finally {
      // The library's own cache (skinned, morphed and batched meshes, through super.getBVH) is cleared after each
      // update as the library's update does; the plain meshes' BVHs are kept in `built`.
      ;(this as unknown as { _bvhCache: Map<string, unknown> })._bvhCache.clear()
    }
  }

  private async sliced(state: PackedState, updateId: number) {
    let longest = 0
    let start = performance.now()
    const current = () => {
      if (updateId !== state._updateId) throw SUPERSEDED
    }
    const pause = async () => {
      current()
      const spent = performance.now() - start
      if (spent < SLICE_MS) return
      longest = Math.max(longest, spent)
      await nextTask()
      current()
      start = performance.now()
    }

    // 1. The BVHs of geometries that are new or changed (the library's walk: the given meshes and their children).
    const root = this.getRootObject()
    const stale = new Set<BufferGeometry>()
    let total = 0
    root.traverse((object) => {
      const mesh = object as PlainMesh
      if (!mesh.isMesh) return
      total++
      if (!isPlainMesh(mesh)) return
      const entry = this.built.get(mesh.geometry)
      if (!entry || entry.version !== geometryVersion(mesh.geometry)) stale.add(mesh.geometry)
    })
    for (const geometry of stale) {
      current()
      this.built.set(geometry, { bvh: new MeshBVH(geometry, { strategy: SAH }), version: geometryVersion(geometry) })
      await pause()
    }
    // Non-plain meshes (skinned, morphed, batched) go through the library's own getBVH, which may build.
    const bvhOf = (object: Object3D, instanceId: number, target: Range) => {
      const found = this.getBVH(object, instanceId, target)
      if (found instanceof Promise) throw new Error('GIBVH: a BVH was still building')
      return found as unknown as BVHRoots | null
    }

    // 2. The cluster tree over every object (one piece: the library builds it in one call). Each object's BVH and range
    // are kept as the tree got them: the tree's node ids point into those BVHs' roots, so the packing below must use the
    // same ones even if an edit during a pause has since given a mesh new geometry (asking again would build a new BVH,
    // whose roots the ids do not fit, and block the page while it builds).
    const used = new Map<Object3D, { bvh: BVHRoots | null; range: Range }[]>()
    current()
    const bvh = new ClusteredBVH(root, {
      strategy: SAH,
      getBVH: (object: Object3D, instance: number) => {
        const range: Range = { start: 0, count: 0, vertexStart: 0, vertexCount: 0 }
        const found = bvhOf(object, instance, range)
        let list = used.get(object)
        if (!list) used.set(object, (list = []))
        list[instance] = { bvh: found, range }
        return found
      },
      primitiveLimit: total < 3 ? Infinity : 64,
    })
    await pause()

    // 3. What to pack: each geometry once, each referenced cluster subtree once (as the library does, with maps).
    const bvhInfo: GeometryData[] = []
    const bvhInfoOf = new Map<BVHRoots, GeometryData>()
    const subtreeInfo: Subtree[] = []
    const subtreeMap = new Map<string, Subtree>()
    let bvhNodesBufferLength = (bvh._roots.reduce((sum, r) => sum + r.byteLength / BYTES_PER_NODE, 0) as number) * GPU_BYTES_PER_NODE
    let indexBufferLength = 0
    let attributesBufferLength = 0
    const primitiveInfo: { objectIndex: number; subtree: Subtree; nodeOffset?: number }[] = []
    let maxSubtreeDepth = 0
    const transformMap = state._getTransformMap(bvh)
    const { primitiveBuffer, primitiveBufferStride } = bvh
    for (let i = 0, l = primitiveBuffer.length; i < l; i += primitiveBufferStride) {
      const compositeId = primitiveBuffer[i]
      const compositeNodeId = primitiveBuffer[i + 1]
      const object = bvh.objects[bvh.getObjectId(compositeId)] as Object3D
      const instanceId = bvh.getInstanceId(compositeId)
      const entry = used.get(object)?.[instanceId]
      const primBvh = entry?.bvh
      if (!entry || !primBvh) throw new Error('BVHComputeData: BVH not found.')
      const objectRange = entry.range
      let data = bvhInfoOf.get(primBvh)
      if (!data) {
        data = { index: bvhInfo.length, bvh: primBvh, range: objectRange, indexOffset: 0, attributesOffset: 0 }
        indexBufferLength += objectRange.count
        attributesBufferLength += objectRange.vertexCount
        bvhInfo.push(data)
        bvhInfoOf.set(primBvh, data)
      }
      const rootIndex = bvh.getBVHRootIndex(compositeNodeId)
      const node = bvh.getBVHNodeIndex(compositeNodeId) / UINT32_PER_NODE
      const subtreeKey = `${data.index}_${rootIndex}_${node}`
      let subtree = subtreeMap.get(subtreeKey)
      if (subtree === undefined) {
        const size = getSubtreeNodeCount(primBvh._roots[rootIndex], node)
        subtree = { data, root: rootIndex, node, size, base: 0 }
        subtreeMap.set(subtreeKey, subtree)
        subtreeInfo.push(subtree)
        bvhNodesBufferLength += size * GPU_BYTES_PER_NODE
        maxSubtreeDepth = Math.max(maxSubtreeDepth, getMaxNodeDepth(primBvh._roots[rootIndex], node))
      }
      const record = transformMap.get(`${compositeId}_${rootIndex}`)
      if (!record) throw new Error('BVHComputeData: object record not found.')
      primitiveInfo.push({ objectIndex: record.objectIndex, subtree })
    }
    // The traversal depth the compute stack must hold (the TLAS leaf pushes one node instead of two).
    if (getMaxNodeDepth(bvh._roots[0]) + maxSubtreeDepth - 1 > (BVH_STACK_DEPTH as { value: number }).value) {
      throw new Error('BVHComputeData: BVH depth overruns the compute stack depth.')
    }
    await pause()

    // 4. The geometry buffer: every geometry's index data, then its vertex attributes.
    const attributeLayout = getAttributeLayout(this.attributes)
    const geometryBuffer = new Uint32Array(Math.max(indexBufferLength + attributesBufferLength * attributeLayout.stride, 2))
    let geometryWriteOffset = 0
    for (const info of bvhInfo) {
      const attributesLength = info.range.vertexCount * attributeLayout.stride
      info.indexOffset = geometryWriteOffset
      info.attributesOffset = geometryWriteOffset + info.range.count
      const attributesBuffer = new Float32Array(geometryBuffer.buffer, info.attributesOffset * 4, attributesLength)
      appendIndexData(info.bvh, info.range, 0, info.indexOffset, geometryBuffer)
      appendGeometryData(info.bvh, info.range, 0, attributesBuffer, attributeLayout, this)
      geometryWriteOffset += info.range.count + attributesLength
      await pause()
    }

    // 5. The node buffer: the TLAS first, then only the referenced cluster subtrees.
    const bvhNodesBuffer = new ArrayBuffer(bvhNodesBufferLength)
    let nodeWriteOffset = bvh._roots.reduce((sum, r) => sum + r.byteLength / BYTES_PER_NODE, 0) as number
    for (const subtree of subtreeInfo) {
      const { bvh: subtreeBvh, range: subtreeRange } = subtree.data
      // A non-indirect bvh built over a sub-range stores leaf offsets from the start of the whole geometry.
      const triangleOffset = subtreeBvh.indirect ? 0 : -subtreeRange.start / 3
      subtree.base = nodeWriteOffset
      appendBVHSubtree(subtreeBvh._roots[subtree.root], subtree.node, subtree.size, triangleOffset, nodeWriteOffset, bvhNodesBuffer)
      nodeWriteOffset += subtree.size
      await pause()
    }
    current()

    // 6. In one step: the TLAS, the records from the current matrices, and the kept buffers refilled.
    for (const info of primitiveInfo) info.nodeOffset = info.subtree.base
    appendBVHData(bvh, primitiveInfo, 0, bvhNodesBuffer)
    const packedObjects: PackedState['_packedObjects'] = []
    transformMap.forEach(({ object, instanceId, group, objectIndex }) => {
      packedObjects[objectIndex] = { object, instanceId, group, data: null, primitiveRange: null }
    })
    for (const info of primitiveInfo) packedObjects[info.objectIndex].data = info.subtree.data
    state.bvh = bvh
    state._packedObjects = packedObjects
    if (this.recordLength === 0) this.recordLength = (this.structs.objectRecord as { getLength(): number }).getLength()
    // At least two records: three reads a one-element storage buffer as a single value.
    const transformArrayBuffer = new ArrayBuffer(this.recordLength * Math.max(transformMap.size, 2) * 4)
    _inverse.copy(bvh.matrixWorld).invert()
    transformMap.forEach((info) => this.writeObjectRecord(info, _inverse, info.objectIndex, transformArrayBuffer))
    this.keep('nodes', new Uint32Array(bvhNodesBuffer))
    this.keep('objects', new Uint32Array(transformArrayBuffer))
    this.keep('geometry', geometryBuffer)
    if (!this.ready || this.attributeLayout?.stride !== attributeLayout.stride) {
      // The vertex readers depend only on the layout, which stays the same: made once, as the kernel binds them.
      const structs = this.structs as unknown as Record<string, unknown>
      structs.attributes = new StructTypeNode(Object.fromEntries(attributeLayout.members.map((m) => [m.name, m.structType])), 'bvh_GeometryStruct')
      const fns = this.fns as unknown as Record<string, unknown>
      fns.getVertex = getVertexFn(this, attributeLayout)
      fns.getVertexPosition = getVertexPositionFn(this, attributeLayout)
      fns.sampleTrianglePoint = getSampleTrianglePointFn(this)
    }
    this.attributeLayout = attributeLayout as never
    this.ready = true
    this.longestSlice = Math.max(longest, performance.now() - start)
  }

  /** New packed data for `key` copied into the kept buffer (grown when it does not fit), which the storage member uses. */
  private keep(key: StorageKey, data: Uint32Array) {
    let kept = this.kept[key]
    if (!kept || kept.attribute.array.length < data.length) {
      kept?.attribute.dispose()
      const attribute = new StorageBufferAttribute(new Uint32Array(Math.ceil(data.length * HEADROOM)), 1)
      const node = storage(attribute, STORAGE_TYPES[key] as never, 0).toReadOnly().setName(STORAGE_NAMES[key])
      kept = { attribute, node }
      this.kept[key] = kept
      this.generation++
    }
    // What lies past the new data is old and unreferenced: the traversal reaches nodes, records and vertices only
    // through offsets the new data holds.
    ;(kept.attribute.array as Uint32Array).set(data)
    kept.attribute.needsUpdate = true
    ;(this.storage as unknown as Record<StorageKey, unknown>)[key] = kept.node
  }

  /** Frees the kept buffers (the storage members point at them, so the library's dispose reaches them). */
  override dispose() {
    super.dispose()
    for (const key of STORAGE_KEYS) delete this.kept[key]
    this.ready = false
  }

  /**
   * The library's object record (matrix, inverse, visible flag, geometry offsets, at the word offsets it uses), written
   * here for two reasons: a mesh giMeshes did not choose is written as hidden, and the record's length is read once.
   * The library asks three's StructTypeNode for it four times per record, and three lays the struct out again on each
   * call: on the 40-room house that was over half of a rebuild (about 55 of 105 ms).
   */
  override writeObjectRecord(
    info: { object: Object3D; instanceId: number; compositeId: number; group: number; objectIndex: number },
    premultiplyMatrix: Matrix4,
    writeOffset: number,
    targetBuffer: ArrayBuffer,
  ) {
    if (this.recordLength === 0) this.recordLength = (this.structs.objectRecord as { getLength(): number }).getLength()
    if (this.views?.buffer !== targetBuffer) {
      this.views = { buffer: targetBuffer, f32: new Float32Array(targetBuffer), u32: new Uint32Array(targetBuffer) }
    }
    const { f32, u32 } = this.views
    const base = writeOffset * this.recordLength
    const object = info.object as Mesh & { isBatchedMesh?: boolean; getVisibleAt?(id: number): boolean; getMatrixAt?(id: number, m: Matrix4): void }
    if (object.getMatrixAt && (object instanceof InstancedMesh || object.isBatchedMesh === true)) {
      object.getMatrixAt(info.instanceId, _record)
      _record.premultiply(object.matrixWorld)
    } else {
      _record.copy(object.matrixWorld)
    }
    _record.premultiply(premultiplyMatrix)
    _record.toArray(f32, base)
    _record.invert()
    _record.toArray(f32, base + 16)
    let visible = this.allowed.has(object)
    for (let up: Object3D | null = object; up && visible; up = up.parent) visible = up.visible
    const batched = info.object as { isBatchedMesh?: boolean; getVisibleAt?(id: number): boolean }
    if (visible && batched.isBatchedMesh && batched.getVisibleAt) visible = batched.getVisibleAt(info.instanceId)
    u32[base + 32] = visible ? 1 : 0
    const packed = (this as unknown as { _packedObjects: { data: { indexOffset: number; attributesOffset: number } }[] })._packedObjects
    u32[base + 33] = packed[writeOffset].data.indexOffset
    u32[base + 34] = packed[writeOffset].data.attributesOffset
  }
}

/** The rays a probe can trace in a frame: its own count, or more during the fast window. */
const rayCapacity = (rays: number, factor: number) => Math.min(MAX_RAYS, rays * Math.max(1, factor))

const RAD = Math.PI / 180
const _a = new Vector3()
const _b = new Vector3()
const _matrix = new Matrix4()
const _colour = new Color()
const _quaternion = new Quaternion()
const _rotation = new Matrix4()

/** The material a BVH object (a mesh, or one of its geometry groups) is drawn with. */
function materialOf(mesh: Mesh, group: number): Material | null {
  if (!Array.isArray(mesh.material)) return mesh.material
  const index = mesh.geometry.groups[group]?.materialIndex ?? 0
  return mesh.material[index] ?? mesh.material[0] ?? null
}

/**
 * A BVH object's surface for the rays: its albedo (albedo.ts: the material's colour, linear, times its picture's and its
 * vertex colours' means), times the instance's colour; w says which faces count as front (0 the winding's, 1 both, 2
 * the winding's mirrored, for a mesh turned inside out by a negative scale).
 */
function writeSurface(target: Float32Array, at: number, object: Object3D, instanceId: number, group: number) {
  const mesh = object as Mesh
  const material = materialOf(mesh, group)
  surfaceAlbedo(material, mesh.geometry, _colour)
  let determinant = mesh.matrixWorld.determinant()
  if (mesh instanceof InstancedMesh) {
    if (mesh.instanceColor) {
      const instance = new Color()
      mesh.getColorAt(instanceId, instance)
      _colour.multiply(instance)
    }
    mesh.getMatrixAt(instanceId, _matrix)
    determinant *= _matrix.determinant()
  }
  const sides = material?.side === DoubleSide ? 1 : determinant < 0 ? 2 : 0
  target[at * 4] = _colour.r
  target[at * 4 + 1] = _colour.g
  target[at * 4 + 2] = _colour.b
  target[at * 4 + 3] = sides
}

/** A uniformly random rotation (Shoemake's method), a fresh turn of the ray set each frame. */
function randomRotation(target: Matrix3): Matrix3 {
  const u1 = Math.random()
  const u2 = Math.random() * 2 * Math.PI
  const u3 = Math.random() * 2 * Math.PI
  const a = Math.sqrt(1 - u1)
  const b = Math.sqrt(u1)
  _quaternion.set(a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3))
  return target.setFromMatrix4(_matrix.makeRotationFromQuaternion(_quaternion))
}

interface Kernels {
  /** the buffers the trace was built around (see traceKey): it is built again only when one of them is replaced */
  key: string
  trace: ComputeNode
  sky: Node & { value: Texture }
  irradiance: ComputeNode
  distance: ComputeNode
  copyIrradiance: ComputeNode
  copyDistance: ComputeNode
}

interface NodeLibraryLike {
  materialNodes: Map<string, unknown>
}

export class DDGISystem {
  readonly uniforms: VolumeUniforms = volumeUniforms()
  readonly maps = new ProbeMaps()
  readonly volume = new DDGIVolume(this.maps, this.uniforms)
  private readonly materialClasses = ddgiMaterialClasses(this.volume)
  /** until the first scene check, a small grid round the centre */
  layout: ProbeLayout = probeLayout(new Box3())
  raysPerProbe = DEFAULT_RAYS
  enabled = false
  frames = 0
  resets = 0
  bvhBuilds = 0
  lastBvhMs = 0
  lastBvhBlockMs = 0
  traceBuilds = 0
  giMeshCount = 0
  lastError: string | null = null
  /** the blend's time constants (s) and fast window (ms), tunable from the hook */
  tauFast = TAU_FAST_S
  tauSlow = TAU_SLOW_S
  fastWindowMs = FAST_WINDOW_MS
  lastHysteresis = 0
  /** the materials take the probes (see engage) */
  engaged = false
  /** during the fast window the probes trace this many times their rays (FAST_RAY_FACTOR) */
  fastRayFactor = FAST_RAY_FACTOR

  /** sized for the fast window's rays (FAST_RAY_FACTOR) */
  private rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * rayCapacity(DEFAULT_RAYS, FAST_RAY_FACTOR) * 4), 4)
  private bvh: GIBVH | null = null
  /** per BVH object, kept across rebuilds (grown with headroom when an edit adds objects), like the BVH's buffers */
  private surfaces: StorageBufferAttribute | null = null
  private surfacesGeneration = 0
  private kernels: Kernels | null = null
  private blends: Pick<Kernels, 'irradiance' | 'distance' | 'copyIrradiance' | 'copyDistance'> | null = null
  private building = false
  /** what the BVH was last built from */
  private signature = ''
  /** a different signature seen, and since when it has stayed the same */
  private pending: { signature: string; since: number } | null = null
  private traced: Mesh[] = []
  private lastCheck = -Infinity
  /** the first frame after the probes move writes straight in: what they had was for other places */
  private fresh = true
  /** the blend's own clock (s): the sum of the frame times it blended with, so an override (setDtOverride) runs it too */
  private clock = 0
  /** the clock time until which the fast tau holds */
  private fastUntil = 0
  /** the clock time the probes have blended since the first build after enabling; the materials switch at fastWindow */
  private warm = 0
  private lastFrameAt: number | null = null
  private dtOverride: number | null = null
  private disposed = false
  private sun: DirectionalLight | null = null
  private lastToSun = new Vector3(0, 1, 0)
  private lastSunRadiance = new Vector3(-1, -1, -1)
  private lastRotation = ''
  private readonly fills = new Map<HemisphereLight, number>()
  private savedMaterials: { standard: unknown; physical: unknown } | null = null

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly content: () => Object3D | null,
  ) {
    this.applyLayout(this.layout)
  }

  get probes(): number {
    return this.layout.counts[0] * this.layout.counts[1] * this.layout.counts[2]
  }

  /** Back to the quick blend for a while (fastWindowMs of the blend's clock): the scene or the light changed. */
  reset() {
    this.fastUntil = this.clock + this.fastWindowMs / 1000
    this.resets++
  }

  setRaysPerProbe(n: number) {
    const rays = Math.max(1, Math.min(MAX_RAYS, Math.round(n)))
    if (rays === this.raysPerProbe) return
    this.raysPerProbe = rays
    // Every pass reads the ray buffer, so all of them are made again around the new one, and the old one is freed.
    this.disposeKernels()
    this.rays.dispose()
    this.rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * rayCapacity(rays, this.fastRayFactor) * 4), 4)
    this.reset()
  }

  setBlendTimes({ tauFast, tauSlow, fastWindowMs }: { tauFast?: number; tauSlow?: number; fastWindowMs?: number }) {
    if (tauFast !== undefined && tauFast > 0) this.tauFast = tauFast
    if (tauSlow !== undefined && tauSlow > 0) this.tauSlow = tauSlow
    if (fastWindowMs !== undefined && fastWindowMs >= 0) this.fastWindowMs = fastWindowMs
  }

  setFastRayFactor(factor: number) {
    const next = Math.max(1, Math.round(factor))
    if (next === this.fastRayFactor) return
    this.fastRayFactor = next
    // The ray buffer is sized for the fast window's rays, so it is made again (with every pass) for the new count.
    const rays = this.raysPerProbe
    this.raysPerProbe = 0
    this.setRaysPerProbe(rays)
  }

  /** Dev: the blend takes this frame time (ms) instead of the measured one; null goes back to measuring. */
  setDtOverride(ms: number | null) {
    this.dtOverride = ms === null || !(ms >= 0) ? null : ms
  }

  setSkyIntensity(value: number) {
    this.uniforms.skyIntensity.value = Math.max(0, value)
  }

  /** Dev switch: the reflections dimmed indoors by the probes (on, the default) or left as the open sky's (off). */
  setReflectionOcclusion(on: boolean) {
    this.uniforms.reflectionOcclusion.value = on ? 1 : 0
  }

  /**
   * On: the probes start building and blending at once, but the scene stays exactly as v28 draws it (three's material
   * classes, the hemisphere on) until they are ready (see engage); a first build that fails leaves it so. Off: back to
   * v28 at once.
   */
  setEnabled(on: boolean) {
    if (on === this.enabled || (on && this.disposed)) return
    this.enabled = on
    if (on) {
      // What the maps hold is from before (or nothing): the first blend writes straight in, and the materials wait for
      // a whole fast window of blending again.
      this.fresh = true
      this.warm = 0
      this.lastFrameAt = null
      this.reset()
    } else {
      this.disengage()
    }
  }

  /**
   * The materials take the probes: the library hands out the swapped classes, the volume joins the scene (it changes
   * the lights key, so every lit material compiles again), and the hemisphere goes off. Done only once the probes have
   * blended for a fast window after the first build: switching before, the house would lose its ambient light and
   * reflections for about half a second while the maps were still empty.
   */
  private engage() {
    if (this.engaged) return
    this.engaged = true
    const library = (this.renderer as unknown as { library: NodeLibraryLike }).library
    // NodeLibrary.addMaterial refuses to replace a type it has, so its map is set directly.
    this.savedMaterials = {
      standard: library.materialNodes.get('MeshStandardMaterial'),
      physical: library.materialNodes.get('MeshPhysicalMaterial'),
    }
    library.materialNodes.set('MeshStandardMaterial', this.materialClasses.standard)
    library.materialNodes.set('MeshPhysicalMaterial', this.materialClasses.physical)
    this.scene.add(this.volume)
    this.quietFills()
    this.rebuildMaterials()
  }

  /** Exactly v28 again: three's classes, no volume, the hemisphere's intensity back. */
  private disengage() {
    if (!this.engaged) return
    this.engaged = false
    const library = (this.renderer as unknown as { library: NodeLibraryLike }).library
    this.scene.remove(this.volume)
    if (this.savedMaterials) {
      library.materialNodes.set('MeshStandardMaterial', this.savedMaterials.standard)
      library.materialNodes.set('MeshPhysicalMaterial', this.savedMaterials.physical)
      this.savedMaterials = null
    }
    for (const [light, intensity] of this.fills) light.intensity = intensity
    this.fills.clear()
    this.rebuildMaterials()
  }

  /** Every lit material is built again with (or without) the volume and the swapped environment. */
  private rebuildMaterials() {
    this.scene.traverse((object) => {
      const material = (object as Mesh).material as Material | Material[] | undefined
      if (!material) return
      for (const m of Array.isArray(material) ? material : [material]) m.needsUpdate = true
    })
  }

  /** The frame time the blend uses (s): measured between frames, or the dev override, clamped to 0..MAX_DT_S. */
  private frameTime(now: number): number {
    const last = this.lastFrameAt
    this.lastFrameAt = now
    const ms = this.dtOverride ?? (last === null ? 1000 / 60 : now - last)
    return Math.min(MAX_DT_S, Math.max(0, ms / 1000))
  }

  /** One frame: check the scene now and then, follow the sun and the environment, trace and blend. */
  frame() {
    if (!this.enabled) return
    if (this.engaged) this.quietFills()
    const now = performance.now()
    const dt = this.frameTime(now)
    if (now - this.lastCheck >= CHECK_MS) {
      this.lastCheck = now
      this.checkScene(now)
    }
    this.followSun()
    this.followEnvironment()
    const environment = this.scene.environment
    // While a rebuild runs, the probes go on tracing the last BVH: its buffers change only when the new one is ready.
    if (!environment || !this.bvh?.ready || !this.surfaces) return
    if (this.kernels?.key !== this.traceKey()) this.buildKernels(environment)
    const kernels = this.kernels
    if (!kernels) return
    if (kernels.sky.value !== environment) kernels.sky.value = environment
    const mipmaps = (environment as Texture & { mipmaps?: unknown[] }).mipmaps
    const maxLod = Math.max(0, (mipmaps?.length ?? 1) - 1)
    this.uniforms.skyLevel.value = maxLod * SKY_ROUGHNESS * (2 - SKY_ROUGHNESS)

    const fast = this.clock < this.fastUntil
    let hysteresis = Math.exp(-dt / (fast ? this.tauFast : this.tauSlow))
    if (this.fresh) {
      hysteresis = 0
      this.fresh = false
    }
    this.clock += dt
    this.uniforms.hysteresis.value = hysteresis
    this.lastHysteresis = hysteresis
    const rays = fast ? rayCapacity(this.raysPerProbe, this.fastRayFactor) : this.raysPerProbe
    // The passes take the count from this uniform (and the Fibonacci set is made for it), so it can change per frame.
    this.uniforms.rayCount.value = rays
    randomRotation(this.uniforms.rotation.value)

    const counts = passCounts(this.probes, rays)
    kernels.trace.count = counts.trace
    kernels.irradiance.count = counts.irradiance
    kernels.distance.count = counts.distance
    kernels.copyIrradiance.count = counts.copyIrradiance
    kernels.copyDistance.count = counts.copyDistance
    try {
      this.renderer.compute([kernels.trace, kernels.irradiance, kernels.distance, kernels.copyIrradiance, kernels.copyDistance])
      this.frames++
      this.warm += dt
      if (!this.engaged && this.warm >= this.fastWindowMs / 1000) this.engage()
    } catch (error) {
      this.fail(error)
    }
  }

  dispose() {
    this.setEnabled(false)
    // A rebuild still running sees this (and the BVH's own dispose stops its update) and writes nothing.
    this.disposed = true
    this.disposeKernels()
    this.bvh?.dispose()
    this.bvh = null
    // Each buffer's dispose is what frees it on the GPU (three listens for the event).
    this.surfaces?.dispose()
    this.surfaces = null
    this.rays.dispose()
    this.maps.dispose()
  }

  /** The traced meshes counted by kind, for the dev hook. */
  meshKinds(): Record<string, number> {
    return meshKinds(this.traced)
  }

  get rebuildPending(): boolean {
    return this.pending !== null || this.building
  }

  /** The hemisphere fill off while the probes give the diffuse light; R3F makes a new light when its args change. */
  private quietFills() {
    for (const child of this.scene.children) {
      if (child instanceof HemisphereLight && child.intensity !== 0) {
        this.fills.set(child, child.intensity)
        child.intensity = 0
      }
    }
    for (const light of this.fills.keys()) if (!light.parent) this.fills.delete(light)
  }

  /** The sun: the shadow-casting directional light. A turn past SUN_RESET_DEGREES resets the probes. */
  private followSun() {
    const sun = this.sun
    const radiance = this.uniforms.sunRadiance.value
    if (!sun || !sun.parent) {
      radiance.set(0, 0, 0)
      return
    }
    sun.getWorldPosition(_a)
    sun.target.getWorldPosition(_b)
    const toSun = _a.sub(_b).normalize()
    this.uniforms.toSun.value.copy(toSun)
    radiance.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity)
    if (toSun.angleTo(this.lastToSun) > SUN_RESET_DEGREES * RAD) {
      this.lastToSun.copy(toSun)
      this.reset()
    }
    // The rest tau is long (TAU_SLOW_S), so a sun that dims or warms resets too, rather than taking seconds to show.
    const last = this.lastSunRadiance
    const change = _a.subVectors(radiance, last).length() / Math.max(last.length(), 1e-6)
    if (change > SUN_RESET_CHANGE) {
      if (last.x >= 0) this.reset()
      last.copy(radiance)
    }
  }

  /**
   * The sky the rays see, turned as the materials see it (scene.environmentRotation, read every frame; a turn resets
   * the probes). Its strength is the map's own, not scene.environmentIntensity (see VolumeUniforms.skyIntensity), so
   * the walking dim (0.6 to 0.3) changes only the reflections and does not reset the probes.
   */
  private followEnvironment() {
    const { environmentRotation } = this.scene
    const rotation = `${environmentRotation.x},${environmentRotation.y},${environmentRotation.z},${environmentRotation.order}`
    if (rotation === this.lastRotation) return
    if (this.lastRotation !== '') this.reset()
    this.lastRotation = rotation
    // PMREMNode samples along the inverse turn (materialEnvRotation is the rotation's transpose); the same here.
    _rotation.makeRotationFromEuler(environmentRotation).transpose()
    this.uniforms.environmentRotation.value.setFromMatrix4(_rotation)
  }

  /**
   * Whether what the rays see changed. A change is rebuilt only once the scene has stayed the same for SETTLE_MS, so
   * a drag (a new wall every frame) costs one rebuild when it stops, not one per step.
   */
  private checkScene(now: number) {
    this.sun = null
    for (const child of this.scene.children) {
      if (child instanceof DirectionalLight && child.castShadow) this.sun = child
    }
    if (this.building) return
    const meshes = giMeshes(this.scene)
    const signature = meshSignature(meshes)
    if (signature === this.signature) {
      this.pending = null
      this.refreshSurfaces()
      return
    }
    if (this.pending?.signature !== signature) {
      this.pending = { signature, since: now }
      return
    }
    if (now - this.pending.since < SETTLE_MS) return
    this.pending = null
    this.signature = signature
    void this.rebuild(meshes)
  }

  /**
   * The BVH and the surfaces again for the current meshes, and the probes moved if the house's bounds did. The new
   * layout is applied only when the new BVH is swapped in: frames during the build go on tracing the old BVH, which
   * belongs to the old probe positions (and the fresh write a move needs is kept for the new data).
   */
  private async rebuild(meshes: Mesh[]) {
    this.building = true
    const start = performance.now()
    try {
      const root = this.content()
      // The house's bounds (the content, without the scenery); the whole scene would include the sky box.
      const layout = probeLayout(root ? houseBounds(root) : new Box3())
      this.giMeshCount = meshes.length
      this.traced = meshes
      if (meshes.length === 0) {
        // Nothing to trace (an empty scene): the probes keep what they had.
        this.disposeTrace()
        this.bvh?.dispose()
        this.bvh = null
        if (!sameLayout(layout, this.layout)) this.applyLayout(layout)
        return
      }
      if (!this.bvh) this.bvh = new GIBVH(meshes, { attributes: { position: 'vec4f' } })
      const bvh = this.bvh
      bvh.objects = meshes
      bvh.allowed = new Set(meshes)
      const done = await bvh.refresh()
      // Superseded: dispose (an unmount) bumped the update id, or the BVH was replaced. Nothing to write or report.
      if (!done || this.disposed || this.bvh !== bvh) return
      // In the same task as the update's last step, so a frame never traces the new BVH with the old surfaces or the
      // old probe positions.
      const surfacesStart = performance.now()
      this.writeSurfaces(bvh)
      if (!sameLayout(layout, this.layout)) this.applyLayout(layout)
      this.lastBvhBlockMs = bvh.longestSlice + (performance.now() - surfacesStart)
      this.bvhBuilds++
      this.lastBvhMs = performance.now() - start
      this.reset()
    } catch (error) {
      if (this.disposed) return
      this.fail(error)
      this.disposeTrace()
      this.bvh?.dispose()
      this.bvh = null
    } finally {
      this.building = false
    }
  }

  /** Every BVH object's surface into the kept buffer, grown (and the trace built again) when they no longer fit. */
  private writeSurfaces(bvh: GIBVH) {
    const infos = bvh.getAllObjectInfo()
    // At least two entries: three reads a one-element storage buffer as a single value.
    const needed = Math.max(2, infos.length) * 4
    if (!this.surfaces || this.surfaces.array.length < needed) {
      this.surfaces?.dispose()
      this.surfaces = new StorageBufferAttribute(new Float32Array(Math.ceil(needed * HEADROOM)), 4)
      this.surfacesGeneration++
    }
    const array = this.surfaces.array as Float32Array
    for (const info of infos) writeSurface(array, info.objectIndex, info.object, info.instanceId, info.group)
    this.surfaces.needsUpdate = true
  }

  /** A repaint changes a colour without changing geometry: the surfaces are written again when they differ. */
  private refreshSurfaces() {
    const { bvh, surfaces } = this
    if (!bvh?.ready || !surfaces) return
    const array = surfaces.array as Float32Array
    const infos = bvh.getAllObjectInfo()
    const next = new Float32Array(Math.max(2, infos.length) * 4)
    for (const info of infos) writeSurface(next, info.objectIndex, info.object, info.instanceId, info.group)
    for (let i = 0; i < next.length; i++) {
      if (array[i] !== next[i]) {
        array.set(next)
        surfaces.needsUpdate = true
        // The rest tau is long, so a repaint takes the fast blend rather than seconds to show.
        this.reset()
        return
      }
    }
  }

  private applyLayout(layout: ProbeLayout) {
    this.layout = layout
    const { origin, spacing, counts } = layout
    this.uniforms.origin.value.copy(origin)
    this.uniforms.spacing.value.copy(spacing)
    this.uniforms.counts.value.set(counts[0], counts[1], counts[2])
    this.uniforms.probeCount.value = this.probes
    this.uniforms.maxDistance.value = spacing.length() * MAX_DISTANCE_CELLS
    this.fresh = true
  }

  /** Which buffers the trace reads: the same key means the built kernel still binds the right ones. */
  private traceKey(): string {
    return `${this.bvh?.generation ?? 0}:${this.surfacesGeneration}`
  }

  private buildKernels(environment: Texture) {
    const { bvh, surfaces } = this
    if (!bvh || !surfaces) return
    this.disposeTrace()
    if (!this.blends) {
      this.blends = {
        irradiance: blendIrradianceKernel(this.maps, this.rays, this.uniforms),
        distance: blendDistanceKernel(this.maps, this.rays, this.uniforms),
        copyIrradiance: copyKernel('irradiance', this.maps, this.uniforms),
        copyDistance: copyKernel('distance', this.maps, this.uniforms),
      }
    }
    const { node, sky } = traceKernel({ bvh, surfaces, maps: this.maps, environment, uniforms: this.uniforms, rays: this.rays })
    this.kernels = { key: this.traceKey(), trace: node, sky, ...this.blends }
    this.traceBuilds++
  }

  private disposeTrace() {
    this.kernels?.trace.dispose()
    this.kernels = null
  }

  private disposeKernels() {
    this.disposeTrace()
    if (this.blends) {
      this.blends.irradiance.dispose()
      this.blends.distance.dispose()
      this.blends.copyIrradiance.dispose()
      this.blends.copyDistance.dispose()
    }
    this.blends = null
  }

  private fail(error: unknown) {
    this.lastError = error instanceof Error ? error.message : String(error)
    console.warn('DDGI:', error)
  }

  /** The dev hook: live values, read when asked. */
  hook(): DDGIHook {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const system = this
    return {
      get probes() {
        return system.probes
      },
      get counts() {
        return [...system.layout.counts] as [number, number, number]
      },
      get spacing() {
        return system.layout.spacing.toArray() as [number, number, number]
      },
      get raysPerProbe() {
        return system.raysPerProbe
      },
      setRaysPerProbe: (n) => system.setRaysPerProbe(n),
      reset: () => system.reset(),
      get frames() {
        return system.frames
      },
      get resets() {
        return system.resets
      },
      get bvhBuilds() {
        return system.bvhBuilds
      },
      get lastBvhMs() {
        return system.lastBvhMs
      },
      get giMeshCount() {
        return system.giMeshCount
      },
      meshKinds: () => system.meshKinds(),
      get enabled() {
        return system.enabled
      },
      setEnabled: (on) => system.setEnabled(on),
      get skyIntensity() {
        return system.uniforms.skyIntensity.value
      },
      setSkyIntensity: (value) => system.setSkyIntensity(value),
      get lastError() {
        return system.lastError
      },
      get reflectionOcclusion() {
        return system.uniforms.reflectionOcclusion.value === 1
      },
      setReflectionOcclusion: (on) => system.setReflectionOcclusion(on),
      get lastBvhBlockMs() {
        return system.lastBvhBlockMs
      },
      get traceBuilds() {
        return system.traceBuilds
      },
      get rebuildPending() {
        return system.rebuildPending
      },
      get engaged() {
        return system.engaged
      },
      get tauFast() {
        return system.tauFast
      },
      get tauSlow() {
        return system.tauSlow
      },
      get fastWindowMs() {
        return system.fastWindowMs
      },
      setBlendTimes: (times) => system.setBlendTimes(times),
      setDtOverride: (ms) => system.setDtOverride(ms),
      get lastHysteresis() {
        return system.lastHysteresis
      },
      get fastRayFactor() {
        return system.fastRayFactor
      },
      setFastRayFactor: (factor) => system.setFastRayFactor(factor),
    }
  }
}
