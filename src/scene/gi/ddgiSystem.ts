// v29 DDGI stage 1 (SPEC v29; dev only, behind ?ddgi=1 with the New look on WebGPU): the probe volume over the house,
// kept current every frame. It owns the BVH of what the rays see (giSource), the probes' maps and the compute passes
// (ddgiKernels), the Light that applies them (DDGIVolume), and while it is on it swaps the lit materials' environment for
// reflections only and turns the hemisphere fill off. Turning it off puts all of that back as v28 had it.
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
import { StorageBufferAttribute, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { BVHComputeData } from 'three-mesh-bvh/webgpu'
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
import { giMeshes, meshSignature } from './giSource'
import { probeLayout, sameLayout, type ProbeLayout } from './probeLayout'
import { ReflectionsPhysicalNodeMaterial, ReflectionsStandardNodeMaterial } from './reflectionsOnly'

/** the paper's blend: slow at rest, quicker for a while after the scene or the sun changes */
const HYSTERESIS = 0.97
const RESET_HYSTERESIS = 0.8
const RESET_FRAMES = 30
/** the scene is checked for changes this often (frames) */
const CHECK_EVERY = 10
/** a sun that turns further than this (degrees) resets the probes */
const SUN_RESET_DEGREES = 0.5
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
  readonly enabled: boolean
  setEnabled(on: boolean): void
  /** extra knobs for tuning, not part of the brief's list */
  readonly skyIntensity: number
  setSkyIntensity(value: number): void
  readonly lastError: string | null
}

type Range = { start: number; count: number; vertexStart: number; vertexCount: number }

/**
 * BVHComputeData that keeps each geometry's BVH across rebuilds (the library clears its own cache after each update), so
 * an edit builds BVHs only for the geometries that changed, and that traces only the meshes giMeshes chose: the library
 * packs a mesh's children with it, so any child it was not given is written as hidden.
 */
class GIBVH extends BVHComputeData {
  private readonly built = new WeakMap<BufferGeometry, { bvh: MeshBVH; version: string }>()
  allowed = new Set<Object3D>()

  override getBVH(object: Object3D, instanceId: number, range: Range) {
    const mesh = object as Mesh & { isBatchedMesh?: boolean; isSkinnedMesh?: boolean }
    if (!mesh.isMesh || mesh.isBatchedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences || mesh.geometry.boundsTree) {
      return super.getBVH(object, instanceId, range)
    }
    const geometry = mesh.geometry
    range.start = 0
    range.count = geometry.index ? geometry.index.count : geometry.attributes.position.count
    range.vertexStart = 0
    range.vertexCount = geometry.attributes.position.count
    // Geometry edited in place keeps its object: its data versions tell.
    const version = `${(geometry.attributes.position as { version?: number }).version ?? 0}:${geometry.index?.version ?? 0}`
    let entry = this.built.get(geometry)
    if (!entry || entry.version !== version) {
      entry = { bvh: new MeshBVH(geometry, { strategy: SAH }), version }
      this.built.set(geometry, entry)
    }
    return entry.bvh
  }

  override writeObjectRecord(
    info: { object: Object3D; instanceId: number; compositeId: number; group: number; objectIndex: number },
    premultiplyMatrix: Matrix4,
    writeOffset: number,
    targetBuffer: ArrayBuffer,
  ) {
    super.writeObjectRecord(info, premultiplyMatrix, writeOffset, targetBuffer)
    if (this.allowed.has(info.object)) return
    // The record's visible flag (word 32 of the record, as the library writes it).
    const length = (this.structs.objectRecord as { getLength(): number }).getLength()
    new Uint32Array(targetBuffer)[writeOffset * length + 32] = 0
  }
}

const RAD = Math.PI / 180
const _a = new Vector3()
const _b = new Vector3()
const _matrix = new Matrix4()
const _colour = new Color()
const _quaternion = new Quaternion()

/** The material a BVH object (a mesh, or one of its geometry groups) is drawn with. */
function materialOf(mesh: Mesh, group: number): Material | null {
  if (!Array.isArray(mesh.material)) return mesh.material
  const index = mesh.geometry.groups[group]?.materialIndex ?? 0
  return mesh.material[index] ?? mesh.material[0] ?? null
}

/**
 * A BVH object's surface for the rays: the material's base colour (linear, as three keeps colours; a texture is not
 * read in this stage), times the instance's colour; w says which faces count as front (0 the winding's, 1 both, 2 the
 * winding's mirrored, for a mesh turned inside out by a negative scale).
 */
function writeSurface(target: Float32Array, at: number, object: Object3D, instanceId: number, group: number) {
  const mesh = object as Mesh
  const material = materialOf(mesh, group) as (Material & { color?: Color }) | null
  _colour.set(1, 1, 1)
  if (material?.color) _colour.copy(material.color)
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
  /** until the first scene check, a small grid round the centre */
  layout: ProbeLayout = probeLayout(new Box3())
  raysPerProbe = DEFAULT_RAYS
  enabled = false
  frames = 0
  resets = 0
  bvhBuilds = 0
  lastBvhMs = 0
  giMeshCount = 0
  lastError: string | null = null

  private rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * DEFAULT_RAYS * 4), 4)
  private bvh: GIBVH | null = null
  private surfaces: StorageBufferAttribute | null = null
  private kernels: Kernels | null = null
  private blends: Pick<Kernels, 'irradiance' | 'distance' | 'copyIrradiance' | 'copyDistance'> | null = null
  private building = false
  private signature = ''
  private tick = 0
  /** the first frame after the probes move writes straight in: what they had was for other places */
  private fresh = true
  private resetFrames = RESET_FRAMES
  private sun: DirectionalLight | null = null
  private lastToSun = new Vector3(0, 1, 0)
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

  /** Back to the quick blend for a while: the scene or the sun changed. */
  reset() {
    this.resetFrames = RESET_FRAMES
    this.resets++
  }

  setRaysPerProbe(n: number) {
    const rays = Math.max(1, Math.min(MAX_RAYS, Math.round(n)))
    if (rays === this.raysPerProbe) return
    this.raysPerProbe = rays
    this.rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * rays * 4), 4)
    this.uniforms.rayCount.value = rays
    // Every pass reads the ray buffer, so all of them are made again around the new one.
    this.disposeKernels()
    this.reset()
  }

  setSkyIntensity(value: number) {
    this.uniforms.skyIntensity.value = Math.max(0, value)
  }

  setEnabled(on: boolean) {
    if (on === this.enabled) return
    this.enabled = on
    const library = (this.renderer as unknown as { library: NodeLibraryLike }).library
    if (on) {
      // NodeLibrary.addMaterial refuses to replace a type it has, so its map is set directly.
      this.savedMaterials = {
        standard: library.materialNodes.get('MeshStandardMaterial'),
        physical: library.materialNodes.get('MeshPhysicalMaterial'),
      }
      library.materialNodes.set('MeshStandardMaterial', ReflectionsStandardNodeMaterial)
      library.materialNodes.set('MeshPhysicalMaterial', ReflectionsPhysicalNodeMaterial)
      this.scene.add(this.volume)
      this.quietFills()
    } else {
      this.scene.remove(this.volume)
      if (this.savedMaterials) {
        library.materialNodes.set('MeshStandardMaterial', this.savedMaterials.standard)
        library.materialNodes.set('MeshPhysicalMaterial', this.savedMaterials.physical)
        this.savedMaterials = null
      }
      for (const [light, intensity] of this.fills) light.intensity = intensity
      this.fills.clear()
    }
    // Every lit material is built again with (or without) the volume and the swapped environment.
    this.scene.traverse((object) => {
      const material = (object as Mesh).material as Material | Material[] | undefined
      if (!material) return
      for (const m of Array.isArray(material) ? material : [material]) m.needsUpdate = true
    })
  }

  /** One frame: check the scene now and then, follow the sun, trace and blend. */
  frame() {
    if (!this.enabled) return
    this.quietFills()
    if (this.tick++ % CHECK_EVERY === 0) this.checkScene()
    this.followSun()
    const environment = this.scene.environment
    if (!environment || !this.bvh || this.building) return
    if (!this.kernels) this.buildKernels(environment)
    const kernels = this.kernels
    if (!kernels) return
    if (kernels.sky.value !== environment) kernels.sky.value = environment
    const mipmaps = (environment as Texture & { mipmaps?: unknown[] }).mipmaps
    const maxLod = Math.max(0, (mipmaps?.length ?? 1) - 1)
    this.uniforms.skyLevel.value = maxLod * SKY_ROUGHNESS * (2 - SKY_ROUGHNESS)

    let hysteresis = HYSTERESIS
    if (this.fresh) {
      hysteresis = 0
      this.fresh = false
    } else if (this.resetFrames > 0) {
      hysteresis = RESET_HYSTERESIS
      this.resetFrames--
    }
    this.uniforms.hysteresis.value = hysteresis
    randomRotation(this.uniforms.rotation.value)

    const counts = passCounts(this.probes, this.raysPerProbe)
    kernels.trace.count = counts.trace
    kernels.irradiance.count = counts.irradiance
    kernels.distance.count = counts.distance
    kernels.copyIrradiance.count = counts.copyIrradiance
    kernels.copyDistance.count = counts.copyDistance
    try {
      this.renderer.compute([kernels.trace, kernels.irradiance, kernels.distance, kernels.copyIrradiance, kernels.copyDistance])
      this.frames++
    } catch (error) {
      this.fail(error)
    }
  }

  dispose() {
    this.setEnabled(false)
    this.disposeKernels()
    this.bvh?.dispose()
    this.bvh = null
    this.maps.dispose()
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
  }

  private checkScene() {
    this.sun = null
    for (const child of this.scene.children) {
      if (child instanceof DirectionalLight && child.castShadow) this.sun = child
    }
    if (this.building) return
    const meshes = giMeshes(this.scene)
    const signature = meshSignature(meshes)
    if (signature !== this.signature) {
      this.signature = signature
      void this.rebuild(meshes)
    } else {
      this.refreshSurfaces()
    }
  }

  /** The BVH and the surfaces again for the current meshes, the probes moved if the house's bounds did. */
  private async rebuild(meshes: Mesh[]) {
    this.building = true
    const start = performance.now()
    try {
      const root = this.content()
      // The house's bounds (the content, without the scenery); the whole scene would include the sky box.
      const layout = probeLayout(root ? houseBounds(root) : new Box3())
      if (!sameLayout(layout, this.layout)) this.applyLayout(layout)
      this.giMeshCount = meshes.length
      if (meshes.length === 0) {
        // Nothing to trace (an empty scene): the probes keep what they had.
        this.disposeTrace()
        this.bvh?.dispose()
        this.bvh = null
        return
      }
      if (!this.bvh) this.bvh = new GIBVH(meshes, { attributes: { position: 'vec4f' } })
      else this.bvh.objects = meshes
      this.bvh.allowed = new Set(meshes)
      await this.bvh.update()
      // The library made new buffers: the trace is built again around them (and the new surfaces).
      this.disposeTrace()
      this.surfaces = this.makeSurfaces(this.bvh)
      this.bvhBuilds++
      this.lastBvhMs = performance.now() - start
      this.reset()
    } catch (error) {
      this.fail(error)
      this.bvh?.dispose()
      this.bvh = null
    } finally {
      this.building = false
    }
  }

  private makeSurfaces(bvh: GIBVH): StorageBufferAttribute {
    const infos = bvh.getAllObjectInfo()
    // At least two entries: three reads a one-element storage buffer as a single value.
    const surfaces = new StorageBufferAttribute(new Float32Array(Math.max(2, infos.length) * 4), 4)
    for (const info of infos) writeSurface(surfaces.array as Float32Array, info.objectIndex, info.object, info.instanceId, info.group)
    return surfaces
  }

  /** A repaint changes a colour without changing geometry: the surfaces are written again when they differ. */
  private refreshSurfaces() {
    const { bvh, surfaces } = this
    if (!bvh || !surfaces) return
    const array = surfaces.array as Float32Array
    const next = new Float32Array(array.length)
    for (const info of bvh.getAllObjectInfo()) writeSurface(next, info.objectIndex, info.object, info.instanceId, info.group)
    for (let i = 0; i < array.length; i++) {
      if (array[i] !== next[i]) {
        array.set(next)
        surfaces.needsUpdate = true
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

  private buildKernels(environment: Texture) {
    const { bvh, surfaces } = this
    if (!bvh || !surfaces) return
    if (!this.blends) {
      this.blends = {
        irradiance: blendIrradianceKernel(this.maps, this.rays, this.uniforms),
        distance: blendDistanceKernel(this.maps, this.rays, this.uniforms),
        copyIrradiance: copyKernel('irradiance', this.maps, this.uniforms),
        copyDistance: copyKernel('distance', this.maps, this.uniforms),
      }
    }
    const { node, sky } = traceKernel({ bvh, surfaces, maps: this.maps, environment, uniforms: this.uniforms, rays: this.rays })
    this.kernels = { trace: node, sky, ...this.blends }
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
    }
  }
}
