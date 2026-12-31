// v35 traced glass (SPEC v35): the contract between Bounced light's system (DDGISystem, ddgiEnvironment) and the traced
// glass's pieces (P1 BVH and records, P2 texture layers, P3 shading nodes, P4 switch). Each piece talks to the others
// only through what is here. Loaded with the DDGI chunk: nothing here is fetched while Bounced light is off, and the
// glass sites take their unit data from unitData.ts, which this re-exports.
//
// How the pieces meet:
// - DDGI.tsx (P4) makes the traced system (a GlassClient) with DDGI's system and calls `system.attachGlass(client)`.
//   DDGISystem then calls the client at fixed points (frame, beforeLeave, afterEngage, dispose); the client reaches
//   DDGI only through GlassHost, which DDGISystem implements (P1).
// - The look: DDGI's physical node class (ddgiEnvironment's DDGIPhysicalNodeMaterial) passes its output through
//   `glassOutput.current.output(builder, base)` when the material carries GLASS_MARK set to that GlassOutput's token,
//   and returns its input node itself otherwise: with nothing marked the shader is exactly Bounced light's.
//   `glassUniforms.share` fades it in: 0 must draw exactly `base` (built with If/select, never mix: rule 7).
// - Unit data: every glass pane mesh carries GlassUnitData in `userData[GLASS_UNIT]` (unitData.ts); a pane is known by
//   its `paneKey`, never by mesh identity (rule 6).
import type { DataArrayTexture, Material, Mesh, Object3D, Scene, Texture } from 'three'
import { CustomBlending, DataArrayTexture as ArrayTexture, NoColorSpace, NormalBlending, SRGBColorSpace } from 'three'
import { renderGroup, uniform } from 'three/tsl'
import type { Node, NodeBuilder, StorageBufferNode, UniformNode } from 'three/webgpu'
import type { DDGIVolume } from '../DDGIVolume'
import type { VolumeUniforms } from '../ddgiKernels'
import { NO_MARK } from '../../atmosphere/glow'

export { GLASS_UNIT, PANE_PASS, PANE_TRACED, paneKeyOf, unitDataOf, type GlassUnitData, type PaneKind } from './unitData'

/**
 * The material property that marks a clear glass material for the traced look. Set to the live GlassOutput's token;
 * three copies a material's properties onto the node material it builds and keys its shader by them, so a marked
 * material's shaders are told apart from its unmarked ones (as PROBE_MARK is). material.clone() copies neither this nor
 * GLASS_REFRESH, so the compile ahead marks its copies itself. Set and cleared only with markGlass and unmarkGlass,
 * which keep GLASS_REFRESH with it.
 */
export const GLASS_MARK = 'tracedGlass'

/**
 * The material property markGlass sets to a node. three (r187) uploads a draw's storage buffers and rebinds them only
 * on a full refresh of its render object, which comes each draw only when the material has a Node-valued property
 * (NodeMaterialObserver.containsNode); glass materials have none, so a marked pane's draw would keep the contents and
 * the buffers it first bound: `needsUpdate` on glassData, shading or glassObjects, and a grown buffer swapped in as its
 * node's value, never reached the shader (P0 gate 2; a compute pass refreshes every dispatch, so DDGI's own kernels do
 * not need this). Only marked materials carry it: unmarked draws refresh as on main.
 */
export const GLASS_REFRESH = 'tracedGlassRefresh'

/**
 * v51 (SPEC v51 rule 9): a marked pane blends its colour as before, and leaves the picture's alpha, the mark of what
 * glows behind it, as it is: the traced colour comes with alpha 1, which would wipe it.
 */
const KEEPS_GLOW = { blending: CustomBlending, ...NO_MARK } as const
const AS_MADE = { blending: NormalBlending, blendSrcAlpha: null, blendDstAlpha: null } as const

/** Marks a clear glass material for `token` (GLASS_MARK with GLASS_REFRESH); its shader is built again when changed. */
export function markGlass(material: Material, token: string): void {
  const record = material as unknown as Record<string, unknown>
  if (record[GLASS_MARK] === token && record[GLASS_REFRESH] === glassUniforms.share) return
  record[GLASS_MARK] = token
  record[GLASS_REFRESH] = glassUniforms.share
  Object.assign(material, KEEPS_GLOW)
  material.needsUpdate = true
}

/** Undoes markGlass: the material draws and refreshes as an unmarked one again. */
export function unmarkGlass(material: Material): void {
  const record = material as unknown as Record<string, unknown>
  if (!(GLASS_MARK in record) && !(GLASS_REFRESH in record)) return
  delete record[GLASS_MARK]
  delete record[GLASS_REFRESH]
  Object.assign(material, AS_MADE)
  material.needsUpdate = true
}

/** The traced look's uniforms, in the render group (one value per frame for every pane). */
export const glassUniforms: {
  /** 0: every marked pane draws exactly its unmarked output; 1: the traced colour (rule 7) */
  share: UniformNode<'float', number>
  /** debug view: 0 hybrid, 1 traced shading only, 2 colours, 3 refraction only (design E) */
  mode: UniformNode<'int', number>
} = {
  share: uniform(0).setGroup(renderGroup),
  mode: uniform(0, 'int').setGroup(renderGroup),
}

/** What the class hook calls for a marked material (P3 makes it, P4 sets it in glassOutput). */
export interface GlassOutput {
  /** the value of GLASS_MARK this output is for: a material marked for another (stale) output is drawn as unmarked */
  readonly token: string
  /**
   * The pane's output: `base` is the material's own (vec4(outgoingLight, alpha), before fog, which three adds after).
   * Must return a node that is exactly `base` while glassUniforms.share is 0 and for a pane that is not traced.
   */
  output(builder: NodeBuilder, base: Node): Node
}

/** The GlassOutput the class hook uses; null (the default) leaves every material as Bounced light builds it. */
export const glassOutput: { current: GlassOutput | null } = { current: null }

/**
 * One set of BVH buffers as the shaders read them (three-mesh-bvh's storage proxies and WGSL function nodes). A second
 * view shares the GIBVH's nodes and geometry and has its own records (P0 gate 2: each call reads its own records).
 * three-mesh-bvh names its helpers in fixed WGSL (bvh_RaycastFirstHit, transformRay, intersectRange, ... and the
 * AnyHit-suffixed set), so one shader may hold one first hit and one any-hit, from any views, but never two first hits
 * (or two any-hits): "redeclaration of 'bvh_RaycastFirstHit'" (gate 2). getShapecastFn's `name` renames only the outer
 * function.
 */
export interface BVHView {
  storage: unknown
  fns: {
    /** three-mesh-bvh's first hit on this view's records */
    raycastFirstHit: unknown
    /** an any-hit on this view that never enters the glass proxy object (shadow and visibility rays) */
    opaqueAnyHit: unknown
    // The glass view's fns also carry the BVH's vertex readers (getTriangleIndices, getVertexPosition, getVertex), shared
    // helpers that any number of views may call in one shader.
  }
}

/** What the traced shader binds (5 storage buffers of the default 8: nodes, geometry, glassObjects, glassData, shading). */
export interface GlassViews {
  /** the GIBVH's node and geometry buffers with the glass record buffer (`glassObjects`: the proxy visible) */
  glass: BVHView
  /** the glass proxy's objectIndex */
  proxyObject: UniformNode<'uint', number>
  /** hit records from vec4 0, pane records from vec4 paneBase (layout.ts) */
  glassData: StorageBufferNode<'vec4'>
  paneBase: UniformNode<'uint', number>
  /** per packed vertex: uv, smooth normal, colour or pane index (layout.ts SHADING) */
  shading: StorageBufferNode<'uint'>
}

/** DDGISystem as the traced glass sees it (P1 implements it). */
export interface GlassHost {
  readonly volume: DDGIVolume
  readonly uniforms: VolumeUniforms
  /** DDGI's lamp buffer contents this frame (P3 copies them to a uniform array) */
  readonly lampData: Float32Array
  /** the materials take the probes (DDGI's phase is 'on') */
  readonly engaged: boolean
  /**
   * null until a BVH built with glass wanted is live (its proxy holds every pane; in a scene without glass there is no
   * proxy and proxyObject is 0xffffffff). The same object while its buffers live; a new one when they are made again.
   */
  views(): GlassViews | null
  /**
   * The pane index in the live proxy of the pane this mesh draws, found by the paneKey of its unit data (unitDataOf),
   * never by mesh identity: a remounted mesh with the same paneKey finds the same pane at once. -1 when the mesh has
   * no unit data or its paneKey is not in the live proxy (a pane added since the last rebuild). Called per draw
   * (an object-group uniform), so it is one Map lookup. An InstancedMesh (a railing's glass panels of one size, one
   * GlassUnitData for all) is one pane per instance: this is its first pane's index, and instance i's pane is this plus
   * i (consecutive, in instance order), each with a unit id of its own.
   */
  paneIndex(mesh: Object3D): number
  /** include the glass proxy and the shading buffer from the next rebuild (an incremental refresh if a BVH is live) */
  setGlassWanted(on: boolean): void
  /** these meshes' render data made again, a batch a frame, on DDGI's queue */
  queueRefresh(meshes: Iterable<Mesh>): void
  /** runs `task` when no other compile ahead (DDGI's own included) is running: two at once share the renderer's state */
  runCompile(task: () => Promise<void>): Promise<void>
  /** one compile of `root` through `proxy` with the scene's lights, environment and the effects' target (DDGI's compileInto); whether it ran */
  compileInto(root: Object3D, proxy: Scene): Promise<boolean>
}

/** The traced system as DDGISystem calls it (P4 implements it; attached with DDGISystem.attachGlass). */
export interface GlassClient {
  /** each DDGI frame that traced (after its switch step); not called while Bounced light is off or leaving */
  frame(): void
  /** Bounced light turning off: glassUniforms.share 0 in this call, which comes before DDGI's probeShare 0 in the same frame */
  beforeLeave(): void
  /** Bounced light's switch reached 'on' (the materials take the probes) */
  afterEngage(): void
  /** DDGI's system is being freed */
  dispose(): void
}

/** The pictures of the house's maps as layers of two texture arrays (P2; design B). */
export interface TextureLayers {
  /** rgba8, SRGBColorSpace */
  readonly albedo: DataArrayTexture
  /** rgba8, NoColorSpace */
  readonly normal: DataArrayTexture
  /** the layer holding this texture's picture, or -1 (none, still being filled, or unreadable: see readable) */
  layerOf(texture: Texture | null, slot: 'albedo' | 'normal'): number
  readable(texture: Texture): boolean
  /** layers waiting to be filled; the switch waits for 0 */
  readonly pending: number
  /** called after a layer lands (the records are rewritten at the next check); returns the unsubscribe */
  onChange(callback: () => void): () => void
  dispose(): void
}

/** a one-layer, one-texel array, made when first asked for (nothing is allocated by importing this) */
const blankArray = (colorSpace: string): DataArrayTexture => {
  const texture = new ArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1)
  texture.colorSpace = colorSpace
  texture.needsUpdate = true
  return texture
}
let blank: { albedo: DataArrayTexture; normal: DataArrayTexture } | null = null
const blanks = () => (blank ??= { albedo: blankArray(SRGBColorSpace), normal: blankArray(NoColorSpace) })

/** TextureLayers with no layers: every layerOf -1, nothing pending (for tests, and P3 before P2 lands). */
export const noLayers: TextureLayers = {
  get albedo() {
    return blanks().albedo
  },
  get normal() {
    return blanks().normal
  },
  layerOf: () => -1,
  readable: () => false,
  pending: 0,
  onChange: () => () => {},
  dispose: () => {},
}
