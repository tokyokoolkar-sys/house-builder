// v29 DDGI (SPEC v29; the "Bounced light" setting, WebGPU and the New look only): the probe volume over the house,
// kept current every frame. It owns the BVH of what the rays see (giSource), the probes' maps and the compute passes
// (ddgiKernels), and the volume (DDGIVolume). Once the probes are ready (built and blended for a while) and the lit
// materials' shaders have been compiled with them in the background, it switches those materials, a batch of meshes a
// frame, to an environment node that takes its diffuse light from the probes and dims its reflections indoors
// (ddgiEnvironment), then turns the probes' light on and the hemisphere fill off in one frame. Turning it off puts the
// picture back as v28 had it in one frame, and v28's shaders over the next few.
import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix3,
  Matrix4,
  PointLight,
  Quaternion,
  Scene,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type RenderTarget,
  type Texture,
} from 'three'
import { float, renderGroup, storage, uniform } from 'three/tsl'
import { StorageBufferAttribute, StructTypeNode, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { BYTES_PER_NODE, NOT_INTERSECTED, STOP_TRAVERSAL, UINT32_PER_NODE } from 'three-mesh-bvh/src/core/Constants.js'
import { getRaycastFirstHitFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getRaycastFirstHitFn.js'
import { getSampleTrianglePointFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getSampleTrianglePointFn.js'
import { getShapecastFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getShapecastFn.js'
import { getVertexFn, getVertexPositionFn } from 'three-mesh-bvh/src/webgpu/shapecastFns/getVertexFn.js'
import { rayBoundsDistance } from 'three-mesh-bvh/src/webgpu/shapecastFns/rayShapecastUtils.js'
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
import {
  BVH_STACK_DEPTH,
  BVHComputeData,
  bvhNodeBoundsStruct,
  bvhNodeStruct,
  intersectRayTriangle,
  objectRecordStruct,
  rayStruct,
  wgslTagFn,
} from 'three-mesh-bvh/webgpu'
import { DEFAULT_LOT } from '../../core/lot'
import type { Lot } from '../../core/types'
import { readMeansAhead, surfaceAlbedo } from './albedo'
import { cardDone, makeOnCard } from './cardOnly'
import { ClusterTree } from './clusterTree'
import { isWithin } from '../afterCompile'
import { drawingAgain, renderDataLost } from '../highlight/outlineAhead'
import { REASSIGNED_BY_VIEW } from '../sky/LightPool'
import { skyOf } from '../sky/sunLight'
import { houseBounds } from '../sky/sunLight'
import {
  blendKernel,
  copyKernel,
  lampBuffer,
  MAX_LAMPS,
  MAX_PROBES,
  MAX_RAYS,
  passCounts,
  ProbeMaps,
  traceKernel,
  volumeUniforms,
  type VolumeUniforms,
} from './ddgiKernels'
import { DDGIVolume } from './DDGIVolume'
import { ddgiMaterialClasses, PROBE_MARK } from './ddgiEnvironment'
import { giMeshes, glassPanes, instanceContent, isPlantMesh, meshKinds, meshSignature, paneSignature, surfaceSignature } from './giSource'
import { compileTarget, compileThrough, onceNoneIsLost, sceneLights, type CompilingRenderer } from './compileThrough'
import { ownCopy } from './plainShapes'
import { probeLayout, sameLayout, type ProbeLayout } from './probeLayout'
import { noLayers, unitDataOf, type BVHView, type GlassClient, type GlassHost, type GlassViews, type TextureLayers } from './glass/contract'
import { HIT_VEC4S, HIT_WORDS, OBJECT_VISIBLE_WORD, PANE_VEC4S, PANE_WORDS, paneBaseOf, SHADING_WORDS, VEC4 } from './glass/layout'
import { glassSignature, mergeGlass, type GlassProxy } from './glass/proxy'
import { layerMemory, packShading, writeHitRecord, writePaneRecord } from './glass/records'

/**
 * The blend, by time rather than by frame: each frame a texel keeps h = exp(-dt / tau) of what it had, dt the real time
 * since the last frame, so the probes settle in the same time at 20 FPS as at 120. Which tau:
 * - after an edit, TAU_FAST_S for the probes round what changed (FAST_REGION_MARGIN), for the first half of
 *   FAST_WINDOW_MS, then rising smoothly to the rest tau by its end. An edit's light must be within 1 of 255 a second
 *   after the edit. Light bounces: each frame's rays read last frame's probes, so a room's light settles about
 *   1 / (1 - albedo), some three times, slower than tau; closing a window (the room goes dark, where sRGB magnifies the
 *   last of it) is the slow case. The rise keeps more history, so less flicker, as the probes near their final light.
 * - after a step of the sun or a lamp, TAU_SUN_S for SUN_WINDOW_MS: a time-of-day drag is a step every frame or two,
 *   and the quick tau made it shimmer (0.57 against 0.34 without DDGI, measured in the browser). A big step (past
 *   SUN_JUMP_DEGREES or SUN_JUMP_CHANGE: the slider moved far at once, the sun going) takes TAU_JUMP_S and catches
 *   up at once; a drag catches up once its small steps stop for SUN_PAUSE_S (see SUN_CATCH_UP_MS). A lamp turned on
 *   or off, moved or changed takes a quick window round it (LAMP_WINDOW_MS); a pool light the view moved to another
 *   fixture does not (see followLamps).
 * - otherwise TAU_SLOW_S, for the idle shimmer: at 1 s it is a third of stage 1b's at 120 FPS.
 */
const TAU_FAST_S = 0.03
const TAU_SLOW_S = 1.0
const FAST_WINDOW_MS = 800
/**
 * the share of the fast window the quick tau holds before it rises to the resting one: all of it. Rising from half
 * way left a closed room at 1.4 of its 0.9 at the window's end (it then drained at the slow tau), and the extra rays
 * in the edited region keep the quick blend from flickering
 */
const FAST_HOLD_SHARE = 1
/**
 * the sun blend's tau for the small steps of a time-of-day drag (s): slower than the resting one, so the probes'
 * flicker adds little to the moving shadows' shimmer (in the Dawn harness at 20 FPS the probes added 0.41 to the
 * view's frame-to-frame sd at 1 s, 0.26 at 1.5 s, 0.24 at 2 s), and the light settles within 3 s of the drag's end
 * (2.6 s at 1.5, 3.2 s at 2). The probes trail a dragged sun by about this long.
 */
const TAU_SUN_S = 1.5
/**
 * a drag of the sun that has made no step for this long (s) has stopped (or paused), and the probes catch up at once
 * (the edit's quick blend over the whole volume, see frame). Through the drag they trail the sun by about TAU_SUN_S
 * times the bounce (each bounce goes through the blend again): in the browser, 40-room house at 20 FPS, a 4 s drag at
 * 0.02 h a frame left a ground-floor room's wall 18-25 of 255 behind, and it took 5-7 s to settle on the slow blend;
 * the quick blend brings it within about 2 in half a second. Longer than the gap between a slow drag's steps (0.1 s
 * at 0.02 h a frame), so a drag is not one quick blend after another.
 */
const SUN_PAUSE_S = 0.5
/**
 * the catch-up's own window (ms) and the share of it the quick tau holds before rising to the resting one. An edit's
 * window (all quick, 0.8 s) ended on a noisy estimate that the slow blend then carried for seconds (in the browser
 * after a drag: within 2 of 255 only 1-3.25 s after its end); rising from 0.6 s to the end of 1.5 s, it was within 2
 * at 0.5-0.75 s and wandered less after. Not used for edits: a closed room's light drains too slowly for a rise.
 */
const SUN_CATCH_UP_MS = 1500
const SUN_CATCH_UP_HOLD = 0.4
/**
 * a lamp's change takes the quick blend round it for this long (ms), all of it quick: the light of a room whose lamps
 * all went off drains through its bounces, and the dark end of it shows (sRGB magnifies it). In the browser (v21
 * lights house at night, 20 FPS) the edit's 0.8 s left it at 6 of 255 and 5.7 s to settle; 1.6 s settled it in 1.3 s
 * (2.4 s no sooner).
 */
const LAMP_WINDOW_MS = 1600
/**
 * the same for a jump (the slider moved far at once, the sun going at dusk or coming back, the sky turned), under the
 * catch-up's quick blend (see SUN_CATCH_UP_MS)
 */
const TAU_JUMP_S = 0.5
/** a sun turning further than this in one frame (degrees), or changing by more than this share, has jumped */
const SUN_JUMP_DEGREES = 8
const SUN_JUMP_CHANGE = 0.3
const SUN_WINDOW_MS = 3000
/**
 * how far round what an edit changed (m) the probes take the quick blend: an opening closed changes the light of the
 * whole room behind it, so this is about a large room's depth (3 m left the back of a 4.4 m room on the slow blend,
 * and closing it took 3.2 s)
 */
const FAST_REGION_MARGIN = 6
/** v51: this long after the last change (s) the light has settled: past the longest window, and the slow blend after it */
const SETTLED_S = 6
/** a frame longer than this (a stall, a hidden tab) blends as if it were this long, so one frame does not wipe the maps */
const MAX_DT_S = 0.25
/**
 * during the fast window the probes in the edited region trace this many times their rays: the quick blend keeps
 * little history, and more rays keep it from flickering. Only there, so the cost follows the edit's size: 4x over the
 * whole 40-room house would cost about 3.5 ms more a frame in the Dawn harness (the line is 3).
 */
const FAST_RAY_FACTOR = 4
/** the same for a reset of the whole volume (see frame) */
const EVERYWHERE_RAY_FACTOR = 2
/**
 * v57: and an edit's region traces no more rays in all than such a reset does of the fullest grid. A street comes round the house, so
 * its region held every probe: at four times their rays that was some 20 ms a frame in the 40-room house. A wall, a door or a
 * lamp is far below the line and keeps the four times.
 */
const EDIT_RAYS_PROBES = EVERYWHERE_RAY_FACTOR * MAX_PROBES
/**
 * v51: while the whole volume catches up with the light (a jump, a drag stopped, Walk's sky coming or going), the extra
 * rays are only for the probes this near the camera along each axis (m), about a large room's depth, and for no more
 * than so many of them: the probes stand 0.5 m apart in an ordinary house, where 6 m would be most of it.
 */
const EXTRA_RAYS_NEAR = 6
const EXTRA_RAYS_PROBES = 2500
/** v51: the quick tau (s) of that catch-up, for all probes alike: over TAU_FAST_S by what the rays they go without add in flicker */
const TAU_CATCH_UP_S = 0.045
/**
 * a new grid keeps the probes' light when none of them has moved further than this share of the spacing (see carries).
 * In the 40-room house (1.5 m apart) the few probes at the edge of a sunny patch are then up to 11 of 255 off for a
 * second or two where the top rose by 3 cm (0.02), 19 by 5 cm and 28 by 7; starting anew leaves more of them further off,
 * at random, for as long.
 */
const CARRY_SHARE = 0.025
/**
 * the scene is checked for changes this often (ms): an edit is first seen up to this late, which counts against the
 * one second an edit has to show (a check is about 1.3 ms on the 40-room house)
 */
const CHECK_MS = 50
/**
 * a change seen while a pointer or a repeating key is held, or soon after another, is rebuilt only once what the rays
 * see has stayed the same this long (ms): a drag changes it every frame (or every grid step), and a rebuild per step
 * would stall every one of them. A single edit is rebuilt at once.
 */
const SETTLE_MS = 200
/**
 * a single edit, with the scene still before it and nothing held, is rebuilt once nothing more has changed for this
 * long (ms): walls down reached the scene in two React commits about 100 ms apart in the harness, which made two
 * rebuilds when the first was rebuilt at once
 */
const QUICK_MS = 120
/** a rebuild builds the changed geometries' BVHs in slices of about this long (ms), the frames drawing in between */
const SLICE_MS = 8
/** v55: and splits the tree over all of them, once the longest piece by far, in slices of this long (ms) */
const TREE_SLICE_MS = 5
/**
 * v55: a rebuild under way does nothing in a picture that follows one with a change in it, as the next one is likely to have one
 * too; all in all it lets pictures go by for no longer than this (ms), so that someone who never stops sees new light as well, and
 * the light of a short stop comes at most 0.25 s later for it (holdLag.test.ts)
 */
const HOLD_MS = 150
/** v55: a hand that moves with the button down is taken to go on with the change for this long (ms) after the last one it made */
const HAND_MS = 150
/** v55: how often a rebuild looks again for shapes that changed while it built the others, before it goes on */
const SHAPE_PASSES = 3
/** a buffer that must grow is made this much larger than it needs, so the next edit seldom grows it again */
const HEADROOM = 1.5
/** a sun that turns further than this (degrees) is a sun step */
const SUN_RESET_DEGREES = 0.5
/** a sun whose colour or strength changes by more than this share is a sun step */
const SUN_RESET_CHANGE = 0.01
/**
 * turning on or off makes the render data of this many meshes again a frame: about 0.15 ms each in the Dawn harness
 * (a mesh's main and shadow draws), so all 600 of the 40-room house in one frame took 80 ms; 60 kept each frame under 30
 */
const SWITCH_BATCH = 60
/**
 * v57: a batch waits until the outlines and the sun's shadow are drawn again with the one before it, each in a picture of its
 * own: this many at most, as an outline with nothing in view to draw waits for longer
 */
const BATCH_WAIT = 4
/** a lamp that moves further than this (m), or changes by more than this share, is a light step */
const LAMP_RESET_MOVE = 0.01
const LAMP_RESET_CHANGE = 0.01
export const DEFAULT_RAYS = 64
/** a missed ray reads the environment map at this roughness (blurred a little, so few rays do not speckle) */
const SKY_ROUGHNESS = 0.5
/** a distance map keeps distances up to this many times the diagonal of a probe cell */
const MAX_DISTANCE_CELLS = 1.5

/** The blend's times a dev may set (see DDGIHook.setBlendTimes); a value left out, or not a usable number, stays. */
export interface BlendTimes {
  tauFast?: number
  tauSlow?: number
  tauSun?: number
  tauJump?: number
  fastWindowMs?: number
  sunWindowMs?: number
  holdShare?: number
}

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
  /** v36: the times a scene check wrote the surfaces or the glass records again (something they read had changed) */
  readonly surfaceRefreshes: number
  readonly reflectionOcclusion: boolean
  setReflectionOcclusion(on: boolean): void
  /** the trace kernels built so far: it stays the same across rebuilds unless a buffer had to grow */
  readonly traceBuilds: number
  /** an edit seen and waiting for the scene to settle */
  readonly rebuildPending: boolean
  /** the materials take the probes: after the first build and a fast window of blending (until then v28 draws) */
  readonly engaged: boolean
  /** the blend's time constants (s) and how long the fast and sun ones last after a reset or a step (ms); see TAU_FAST_S */
  readonly tauFast: number
  readonly tauSlow: number
  readonly tauSun: number
  readonly tauJump: number
  readonly fastWindowMs: number
  readonly sunWindowMs: number
  setBlendTimes(times: BlendTimes): void
  /** the share of the fast window the quick tau holds before it rises to the resting one */
  readonly holdShare: number
  /** a fixed frame time (ms) for the blend instead of the measured one, e.g. 50 to blend as at 20 FPS; null: measured */
  setDtOverride(ms: number | null): void
  /** the hysteresis the last traced frame blended with */
  readonly lastHysteresis: number
  /** how many times its rays a probe traces during the fast window (1 turns the extra rays off) */
  readonly fastRayFactor: number
  setFastRayFactor(factor: number): void
  /** the lamps (lit point lights) the rays' hits were lit by last frame */
  readonly lamps: number
  /** frames in which the light pool moved a light to another fixture because the view moved */
  readonly lampSwaps: number
  /** the lit materials have been compiled with the probes for the scene's lights (the switch waits for it) */
  readonly compiled: boolean
  /** how long the last compile ahead took (ms) */
  readonly lastCompileMs: number
  /** v35: how many times a BVH buffer has grown in place (its storage node kept, the trace not built again) */
  readonly bvhGrowths: number
  /** v35 traced glass: rebuilds include the glass proxy and the glass buffers (GlassHost.setGlassWanted) */
  readonly glassWanted: boolean
  setGlassWanted(on: boolean): void
  /** v35: the panes in the live proxy (0: none, or glass not wanted), and its triangles */
  readonly glassPanes: number
  readonly proxyTriangles: number
  /** v35: hit records holding their mean colour (a map that cannot be read: the line is 0), and keeping a layer while theirs fills */
  readonly flatRecords: number
  readonly heldRecords: number
  /** v35: how long the last proxy merge took (ms; 0 without glass) */
  readonly lastProxyMs: number
  /** v35: what the glass rays bind (null: none live), for harnesses */
  glassViews(): GlassViews | null
}

type Range = { start: number; count: number; vertexStart: number; vertexCount: number }
type PlainMesh = Mesh & { isBatchedMesh?: boolean; isSkinnedMesh?: boolean }
type StorageKey = 'nodes' | 'objects' | 'geometry'
/**
 * v35: the traced glass's buffers, kept as the BVH's are (one node each for the GIBVH's life, grown in place): the glass
 * rays' object records (the proxy visible), the hit and pane records (written by DDGISystem), the shading buffer.
 */
type GlassKey = 'glassObjects' | 'glassData' | 'shading'
type KeptKey = StorageKey | GlassKey

const STORAGE_KEYS: StorageKey[] = ['nodes', 'objects', 'geometry']
const GLASS_KEYS: GlassKey[] = ['glassObjects', 'glassData', 'shading']
/** each buffer as the library declares it (BVHComputeData.update), so the kept ones read the same in WGSL */
const STORAGE_TYPES: Record<KeptKey, unknown> = {
  nodes: bvhNodeStruct,
  objects: objectRecordStruct,
  geometry: 'uint',
  glassObjects: objectRecordStruct,
  glassData: 'vec4',
  shading: 'uint',
}
const STORAGE_NAMES: Record<KeptKey, string> = {
  nodes: 'bvh_nodes',
  objects: 'bvh_objects',
  geometry: 'bvh_geometry',
  glassObjects: 'glass_objects',
  glassData: 'glass_data',
  shading: 'glass_shading',
}

const isPlainMesh = (mesh: PlainMesh) =>
  mesh.isMesh && !mesh.isBatchedMesh && !mesh.isSkinnedMesh && !mesh.morphTargetInfluences && !mesh.geometry.boundsTree

/** A geometry's data versions: geometry edited in place keeps its object, and these tell. */
const geometryVersion = (geometry: BufferGeometry) =>
  `${(geometry.attributes.position as { version?: number }).version ?? 0}:${geometry.index?.version ?? 0}`

/**
 * v36 (SPEC v36 rule 9 a): whether a plain mesh is traced with one BVH root over its whole geometry (an indirect BVH,
 * its groups ignored): a mesh with one material, which reads no group (materialOf). A grouped geometry (a BoxGeometry
 * has six) would otherwise be six roots, six TLAS primitives and six object records per instance: the cost of a facade
 * of thousands of copies. A mesh with several materials keeps one root per group, each its own object and material.
 */
const oneRoot = (mesh: Mesh) => !Array.isArray(mesh.material)

/** a geometry's BVH as GIBVH built it, and the data versions it was built from */
type Built = { bvh: MeshBVH; version: string }

const _record = new Matrix4()
/** thrown inside GIBVH's update when a later update or dispose has replaced it */
const SUPERSEDED = Symbol('superseded')
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
/** a page hidden while it waited draws no picture, and nobody sees one held up */
const NO_PICTURE_MS = 100
/** v57 (SPEC v57 rule 56): how long the light being turned on lets what is in the hand go first at most, seconds of its own pictures */
const HANDS_TURN_S = 3
/**
 * v55: once the coming picture is drawn (at once where none are), so that two pieces of a rebuild never stand in one picture.
 * Gives when that picture began, or null where none was drawn.
 */
const nextPicture = (): Promise<number | null> => {
  if (typeof requestAnimationFrame !== 'function' || document.hidden) return nextTask().then(() => null)
  return new Promise((resolve) => {
    const late = setTimeout(() => resolve(null), NO_PICTURE_MS)
    requestAnimationFrame((began = performance.now()) => {
      clearTimeout(late)
      setTimeout(() => resolve(began), 0)
    })
  })
}

type BVHRoots = { _roots: ArrayBuffer[]; indirect?: boolean; geometry: BufferGeometry }
/** shadingOffset: v35, where the geometry's vertex 0 sits in the shading buffer (vertices), when one is written */
type GeometryData = { index: number; bvh: BVHRoots; range: Range; indexOffset: number; attributesOffset: number; shadingOffset: number }
type Subtree = { data: GeometryData; root: number; node: number; size: number; base: number }
type RecordInfo = { object: Object3D; instanceId: number; compositeId: number; group: number; objectIndex: number }

/** what BVHComputeData keeps privately and GIBVH's packing sets as the library's update would */
interface PackedState {
  bvh: unknown
  _packedObjects: { object: Object3D; instanceId: number; group: number; data: GeometryData | null; primitiveRange: null }[]
  _updateId: number
  _getTransformMap(bvh: ClusterTree): Map<string, RecordInfo>
}

const _inverse = new Matrix4()

/**
 * v35: the glass proxy's `visible` word in the glass rays' object records (glassObjects): not 0, so the library's TLAS
 * walk enters it (it tests visible != 0), and not 1, so opaqueAnyHit tells it from every other object without a uniform.
 * The probes' records (objects) hold 0 there: the two arrays differ in that word only.
 */
export const PROXY_VISIBLE = 2

/** objectIndex none (the proxyObject uniform when the live BVH has no glass proxy) */
const NO_OBJECT = 0xffffffff

/**
 * The glass rays' any-hit (shadow and visibility rays: design C, E): three-mesh-bvh 0.10.1's raycastAnyHit
 * (getRaycastAnyHitFn.js) on the glass view, whose transform hook refuses to enter the glass proxy, so glass casts no
 * shadow and does not hide what is seen through it. Its WGSL helpers have names of their own: a shader holds one
 * first hit and one any-hit of the library's fixed names at most (P0 gate 2), and this one never meets the GIBVH's.
 */
function opaqueAnyHitFn(view: { storage: { objects: unknown }; fns: { getTriangleIndices: unknown; getVertexPosition: unknown } }): unknown {
  const { objects } = view.storage
  const { getTriangleIndices, getVertexPosition } = view.fns
  const scratchRayScalar = float(1.0).toVar('glass_rayScalarOpaque')
  return getShapecastFn(view, {
    name: 'glass_RaycastOpaqueAnyHit',
    shapeStruct: rayStruct,
    intersectsBoundsFn: wgslTagFn`
      fn rayIntersectsBoundsOpaque( ray: ${rayStruct}, bounds: ${bvhNodeBoundsStruct} ) -> u32 {
        let dist = ${rayBoundsDistance}( ray, bounds ) * ${scratchRayScalar};
        return u32( dist >= 0.0 && ( ray.maxDist <= 0.0 || dist < ray.maxDist ) );
      }
    `,
    intersectRangeFn: wgslTagFn`
      fn intersectRangeOpaque( ray: ${rayStruct}, offset: u32, count: u32, indexOffset: u32, attributesOffset: u32 ) -> u32 {
        for ( var ti = offset; ti < offset + count; ti = ti + 1u ) {
          let indices = ${getTriangleIndices}( ti, indexOffset );
          let a = ${getVertexPosition}( indices.x, attributesOffset );
          let b = ${getVertexPosition}( indices.y, attributesOffset );
          let c = ${getVertexPosition}( indices.z, attributesOffset );
          let triResult = ${intersectRayTriangle}( ray, a, b, c, 0.0 );
          if ( triResult.didHit && ( ray.maxDist <= 0.0 || triResult.dist * ${scratchRayScalar} < ray.maxDist ) ) {
            return ${STOP_TRAVERSAL}u;
          }
        }
        return ${NOT_INTERSECTED}u;
      }
    `,
    transformShapeFn: wgslTagFn`
      fn transformRayOpaque( ray: ptr<function, ${rayStruct}>, objectIndex: u32 ) -> bool {
        let record = ${objects}[ objectIndex ];
        if ( record.visible == ${PROXY_VISIBLE}u ) {
          return false;
        }
        let toLocal = record.inverseMatrixWorld;
        ray.origin = ( toLocal * vec4f( ray.origin, 1.0 ) ).xyz;
        ray.direction = ( toLocal * vec4f( ray.direction, 0.0 ) ).xyz;
        let len = length( ray.direction );
        ray.direction /= len;
        ${scratchRayScalar} = 1.0 / len;
        return true;
      }
    `,
    resetShapeFn: wgslTagFn`
      fn resetRayScalarOpaque( objectIndex: u32 ) -> void {
        ${scratchRayScalar} = 1.0;
      }
    `,
  })
}

/**
 * BVHComputeData for a scene that is edited while it is traced. Three changes from the library:
 * - its update (`update` below) is the library's (BVHComputeData.update in three-mesh-bvh 0.10.1, pinned), done in
 *   slices: the changed geometries' BVHs, the cluster tree, then the geometry and node packing, waiting for the next
 *   picture whenever a slice has run SLICE_MS (v55: and past those that are changing, see HOLD_MS), and the buffers swapped in one step at the end. One update in one go held the
 *   main thread for about 55 ms on the 40-room house even when one wall had changed. v55: the cluster tree, its longest
 *   piece, is split in slices too (ClusterTree). Each geometry's BVH is kept across updates (the library clears its own cache). v36: a
 *   mesh of one material has one root over its whole geometry (indirect, see oneRoot), not one per group.
 * - the packed data goes into buffers it keeps (with headroom), and the storage members always point at those, so the
 *   compiled trace kernel stays bound to the same GPU buffers and need not be built again after an edit (the library
 *   makes new buffers on every update, and its proxies resolve when a kernel is built). v35: each kept buffer has one
 *   storage node for the GIBVH's whole life; a buffer that must grow becomes a new attribute set as that node's value,
 *   which three binds in place (a storage binding whose attribute changed gets a new bind group, Bindings._update, and
 *   a storage array is runtime-sized in WGSL), so growing needs no new kernel or shader either. `generation` counts the
 *   nodes made (a new node does mean a new kernel), `growths` the times a kept buffer grew.
 * - only the meshes giMeshes chose are traced: the library packs a mesh's children with it, so any child it was not
 *   given is written as hidden (see writeObjectRecord).
 * - v35 traced glass (design A3): `extra` objects (the glass proxy) are packed with the others but hidden from the probes;
 *   while `shading` is set an update also writes the glass rays' records (glassObjects: the same records with the extra
 *   objects' visible word PROXY_VISIBLE) and the shading buffer (records.ts packShading, one entry per packed vertex),
 *   kept like the BVH's own buffers. An update without `shading` frees them. glassView() is the glass rays' BVH: the
 *   same nodes and geometry with the glass records, with its own first hit and opaqueAnyHit.
 */
export class GIBVH extends BVHComputeData {
  /** each plain geometry's BVHs, by how they are built: one root (indirect) or one per group (see oneRoot) */
  private readonly built = new WeakMap<BufferGeometry, { indirect?: Built; grouped?: Built }>()
  private readonly kept: Partial<Record<KeptKey, { attribute: StorageBufferAttribute; node: { value: StorageBufferAttribute } }>> = {}
  allowed = new Set<Object3D>()
  generation = 0
  /** how many times a kept buffer has grown (its node kept, its value swapped) */
  growths = 0
  /** set after the first update: until then there is nothing to trace */
  ready = false
  /** the longest the last update ran without yielding (ms) */
  longestSlice = 0
  /** v55: whether the house is being changed, told when the picture just drawn began: an update then lets the next one go by */
  changing: (picture: number) => boolean = () => false
  /** v55: called in one step with each reading of where the meshes stand: the tree's bounds, and at the end the records */
  reading: () => void = () => {}
  /** v35: objects packed but hidden from the probes (the glass proxy): visible in the glass records only */
  extra: Object3D[] = []
  /** v52: as `extra`, but solid to the glass rays (the plants' stand-ins, giMeshes) */
  plants: Object3D[] = []
  /** v35: the next update writes the glass records and the shading buffer (traced glass wanted); unset, frees them */
  shading = false
  /** v35: the extra object's index in the last update (NO_OBJECT: none) */
  proxyObject = NO_OBJECT
  private glassView: BVHView | null = null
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
    const indirect = oneRoot(mesh)
    // update() builds these first, in slices. A geometry new or changed during one of its pauses is built here, in the
    // cluster tree's one call, rather than traced stale; update() then packs exactly the BVH returned here.
    return (this.upToDate(geometry, indirect) ?? this.build(geometry, indirect)).bvh
  }

  /** The geometry's BVH built this way, while it still matches the geometry's data; undefined when it must be built. */
  private upToDate(geometry: BufferGeometry, indirect: boolean): Built | undefined {
    const both = this.built.get(geometry)
    const entry = indirect ? both?.indirect : both?.grouped
    return entry && entry.version === geometryVersion(geometry) ? entry : undefined
  }

  /**
   * The geometry's BVH built this way, kept. A grouped build sorts the geometry's index in place (its version kept),
   * which the triangle order of a one-root BVH built before it no longer fits: that one is dropped, to be built after
   * (a geometry shared by a mesh of one material and a mesh of several, as the facades' unit box could be).
   */
  private build(geometry: BufferGeometry, indirect: boolean): Built {
    const entry = { bvh: new MeshBVH(geometry, { strategy: SAH, indirect }), version: geometryVersion(geometry) }
    let both = this.built.get(geometry)
    if (!both) this.built.set(geometry, (both = {}))
    if (indirect) {
      both.indirect = entry
    } else {
      both.grouped = entry
      both.indirect = undefined
    }
    return entry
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
    let held = 0
    let start = performance.now()
    const current = () => {
      if (updateId !== state._updateId) throw SUPERSEDED
    }
    const pause = async (limit = SLICE_MS) => {
      current()
      const spent = performance.now() - start
      if (spent < limit) return
      longest = Math.max(longest, spent)
      let picture = await nextPicture()
      current()
      while (picture !== null && held < HOLD_MS && this.changing(picture)) {
        const from = performance.now()
        picture = await nextPicture()
        current()
        held += performance.now() - from
      }
      start = performance.now()
    }

    // 1. The BVHs of geometries that are new or changed (the library's walk: the given meshes and their children).
    // v36: the grouped ones first, as a grouped build drops the geometry's one-root BVH (see build).
    // v55: and once more for those that changed during a pause, which the cluster tree would otherwise build in its one piece.
    const root = this.getRootObject()
    let total = 0
    for (let pass = 0, fresh = true; fresh && pass < SHAPE_PASSES; pass++) {
      const grouped = new Set<BufferGeometry>()
      const indirect = new Set<BufferGeometry>()
      total = 0
      fresh = false
      root.traverse((object) => {
        const mesh = object as PlainMesh
        if (!mesh.isMesh) return
        total++
        if (!isPlainMesh(mesh)) return
        ;(oneRoot(mesh) ? indirect : grouped).add(mesh.geometry)
      })
      for (const [geometries, oneRooted] of [[grouped, false], [indirect, true]] as const) {
        for (const geometry of geometries) {
          if (this.upToDate(geometry, oneRooted)) continue
          current()
          this.build(geometry, oneRooted)
          fresh = true
          await pause()
        }
      }
      // The clusters take about 4 ms on the 40-room house: a piece of their own, unless next to nothing was done yet.
      await pause(1)
    }
    // Non-plain meshes (skinned, morphed, batched) go through the library's own getBVH, which may build.
    const bvhOf = (object: Object3D, instanceId: number, target: Range) => {
      const found = this.getBVH(object, instanceId, target)
      if (found instanceof Promise) throw new Error('GIBVH: a BVH was still building')
      return found as unknown as BVHRoots | null
    }

    // 2. The cluster tree over every object: its clusters in one piece, then split in slices. Each object's BVH and range
    // are kept as the tree got them: the tree's node ids point into those BVHs' roots, so the packing below must use the
    // same ones even if an edit during a pause has since given a mesh new geometry (asking again would build a new BVH,
    // whose roots the ids do not fit, and block the page while it builds).
    const used = new Map<Object3D, { bvh: BVHRoots | null; range: Range }[]>()
    const bvh = new ClusterTree(root, {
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
    this.reading()
    await pause(1)
    // Asked after every node, it looks at the clock after every sixteenth: a look costs about as much as a small node.
    let asked = 0
    while (!bvh.split(() => ++asked % 16 === 0 && performance.now() - start >= TREE_SLICE_MS)) await pause(TREE_SLICE_MS)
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
        data = { index: bvhInfo.length, bvh: primBvh, range: objectRange, indexOffset: 0, attributesOffset: 0, shadingOffset: 0 }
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

    // 4. The geometry buffer: every geometry's index data, then its vertex attributes. v35: with `shading`, the shading
    // buffer too, each geometry's vertices in the order they are packed here.
    const attributeLayout = getAttributeLayout(this.attributes)
    const geometryBuffer = new Uint32Array(Math.max(indexBufferLength + attributesBufferLength * attributeLayout.stride, 2))
    const shadingBuffer = this.shading ? new Uint32Array(Math.max(attributesBufferLength, 2) * SHADING_WORDS) : null
    let geometryWriteOffset = 0
    let shadingWriteOffset = 0
    for (const info of bvhInfo) {
      const attributesLength = info.range.vertexCount * attributeLayout.stride
      info.indexOffset = geometryWriteOffset
      info.attributesOffset = geometryWriteOffset + info.range.count
      const attributesBuffer = new Float32Array(geometryBuffer.buffer, info.attributesOffset * 4, attributesLength)
      appendIndexData(info.bvh, info.range, 0, info.indexOffset, geometryBuffer)
      appendGeometryData(info.bvh, info.range, 0, attributesBuffer, attributeLayout, this)
      geometryWriteOffset += info.range.count + attributesLength
      if (shadingBuffer) {
        info.shadingOffset = shadingWriteOffset
        packShading(shadingBuffer, shadingWriteOffset, info.bvh.geometry, info.range)
        shadingWriteOffset += info.range.vertexCount
      }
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
    this.reading()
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
    // v35: the glass rays' records are the probes' with the extra objects shown (PROXY_VISIBLE), v52 and the plants (1).
    this.proxyObject = NO_OBJECT
    if (shadingBuffer) {
      const glassRecords = new Uint32Array(transformArrayBuffer.slice(0))
      const extra = new Set(this.extra)
      const plants = new Set(this.plants)
      transformMap.forEach(({ object, objectIndex }) => {
        const word = objectIndex * this.recordLength + OBJECT_VISIBLE_WORD
        if (plants.has(object)) glassRecords[word] = 1
        if (!extra.has(object)) return
        glassRecords[word] = PROXY_VISIBLE
        if (this.proxyObject === NO_OBJECT) this.proxyObject = objectIndex
      })
      this.keep('glassObjects', glassRecords)
      this.keep('shading', shadingBuffer)
    } else {
      this.dropGlass()
    }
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

  /**
   * New packed data for `key` copied into the kept buffer, which the storage member uses. The member's node is made
   * once; a buffer that no longer fits is replaced by a larger one set as the same node's value (see the class comment).
   */
  keep(key: KeptKey, data: Uint32Array) {
    let kept = this.kept[key]
    const fresh = () => new StorageBufferAttribute(new Uint32Array(Math.ceil(data.length * HEADROOM)), 1)
    const own = (STORAGE_KEYS as KeptKey[]).includes(key)
    if (!kept) {
      const attribute = fresh()
      const node = storage(attribute, STORAGE_TYPES[key] as never, 0).toReadOnly().setName(STORAGE_NAMES[key]) as unknown as { value: StorageBufferAttribute }
      kept = { attribute, node }
      this.kept[key] = kept
      // The glass buffers are bound by the traced glass's shaders only: the probes' trace kernel is not built again.
      if (own) this.generation++
    } else if (kept.attribute.array.length < data.length) {
      const old = kept.attribute
      kept.attribute = fresh()
      kept.node.value = kept.attribute
      // Its GPU buffer goes (three listens for the event); the next frame binds the new one.
      old.dispose()
      this.growths++
    }
    // What lies past the new data is old and unreferenced: the traversal reaches nodes, records and vertices only
    // through offsets the new data holds.
    ;(kept.attribute.array as Uint32Array).set(data)
    kept.attribute.needsUpdate = true
    if (own) (this.storage as unknown as Record<StorageKey, unknown>)[key as StorageKey] = kept.node
  }

  /** v35: a kept buffer's storage node (the same one for the GIBVH's life once made), or null before it is. */
  keptNode(key: KeptKey): { value: StorageBufferAttribute } | null {
    return this.kept[key]?.node ?? null
  }

  /** v35: where the object's geometry's vertex 0 sits in the shading buffer (vertices), as the last update packed it. */
  shadingOffsetOf(objectIndex: number): number {
    return (this as unknown as PackedState)._packedObjects[objectIndex]?.data?.shadingOffset ?? 0
  }

  /**
   * v35: the glass rays' BVH (design A3): the nodes and geometry of this one with the glass records (glassObjects, the
   * proxy visible), its first hit and opaqueAnyHit, and the vertex readers the hit shading needs. Made once per GIBVH
   * (its nodes are), so the same object while the glass buffers live; null while there are none.
   */
  glassViewOf(): BVHView | null {
    const objects = this.kept.glassObjects?.node
    if (!objects) return null
    if (!this.glassView) {
      const fns = { getTriangleIndices: this.fns.getTriangleIndices, getVertexPosition: this.fns.getVertexPosition, getVertex: this.fns.getVertex }
      const storage = { nodes: this.storage.nodes, geometry: this.storage.geometry, objects }
      const view = { storage, fns, getShapecastFn: (options: Record<string, unknown>) => getShapecastFn(view, options) }
      this.glassView = { storage: view.storage, fns: { ...fns, raycastFirstHit: getRaycastFirstHitFn(view), opaqueAnyHit: opaqueAnyHitFn(view) } }
    }
    return this.glassView
  }

  /** v35: the glass buffers freed (traced glass no longer wanted); made again, with new nodes, when it is. */
  dropGlass() {
    for (const key of GLASS_KEYS) {
      this.kept[key]?.attribute.dispose()
      delete this.kept[key]
    }
    this.glassView = null
    this.proxyObject = NO_OBJECT
  }

  /** Frees the kept buffers (the storage members point at them, so the library's dispose reaches them). */
  override dispose() {
    super.dispose()
    for (const key of STORAGE_KEYS) delete this.kept[key]
    this.dropGlass()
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
const rayCapacity = (rays: number, factor: number) => Math.min(MAX_RAYS, Math.floor(rays * Math.max(1, factor)))

const RAD = Math.PI / 180
const _a = new Vector3()
const _b = new Vector3()
const _matrix = new Matrix4()
const _colour = new Color()
const _quaternion = new Quaternion()
const _rotation = new Matrix4()
const _box = new Box3()
const _sphere = new Sphere()
/** a region that holds every probe (a reset of the whole volume) */
const EVERYWHERE = new Box3(new Vector3(-1e9, -1e9, -1e9), new Vector3(1e9, 1e9, 1e9))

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

/** two lamps (8 floats each: position, distance, colour times intensity, decay) the same within the reset tolerances */
function sameLamp(now: Float32Array | null, before: Float32Array | null): boolean {
  if (!now || !before) return now === before
  for (let k = 0; k < 8; k++) {
    const tolerance = k < 3 ? LAMP_RESET_MOVE : Math.abs(before[k]) * LAMP_RESET_CHANGE
    if (Math.abs(now[k] - before[k]) > tolerance) return false
  }
  return true
}

/**
 * Where a lamp lights the house: round it as far as its light reaches, added to `region`. A lamp of unlimited reach
 * (distance 0) lights it everywhere.
 */
function addLampRegion(region: Box3, lamp: Float32Array) {
  const reach = lamp[3]
  if (!(reach > 0)) {
    region.copy(EVERYWHERE)
    return
  }
  _a.set(lamp[0], lamp[1], lamp[2])
  region.union(_box.setFromCenterAndSize(_a, _b.setScalar(2 * reach)))
}

/** Whose a fast window is (see DDGISystem.reset), and which of two open together is kept. */
type FastKind = 'edit' | 'lamp' | 'catchUp'
const FAST_RANK: Record<FastKind, number> = { catchUp: 0, edit: 1, lamp: 2 }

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

/** What a traced mesh was at the last rebuild: its fingerprint (geometry, data versions, placement) and world bounds. */
interface MeshRecord {
  key: string
  box: Box3
}

type InstancedLike = Mesh & {
  isInstancedMesh?: boolean
  boundingBox?: Box3 | null
  computeBoundingBox?(): void
}

/**
 * One mesh's part of meshSignature: the same things, for telling which meshes an edit changed. v36: an instanced mesh's
 * instance matrices and colours too, by content (instanceContent): an edit that keeps the count is one, the same
 * matrices set again are not.
 */
function meshKey(mesh: Mesh): string {
  const geometry = mesh.geometry
  const position = geometry.attributes.position as { version?: number; data?: { version: number } } | undefined
  const index = geometry.index as { version?: number } | null
  const count = (mesh as Mesh & { count?: number }).count ?? 1
  return `${geometry.uuid}:${position?.data?.version ?? position?.version ?? 0}:${index?.version ?? 0}:${count}:${instanceContent(mesh)}:${mesh.matrixWorld.elements.join(',')}`
}

/**
 * A mesh's world bounds (an instanced mesh's over all its instances). Asked only for a mesh whose key changed: v36, an
 * instanced mesh's bounds are computed again then, as its instances may have moved in place (three keeps the first).
 */
function worldBox(mesh: Mesh, target: Box3): Box3 {
  const instanced = mesh as InstancedLike
  if (instanced.isInstancedMesh && instanced.computeBoundingBox) {
    instanced.computeBoundingBox()
    return target.copy(instanced.boundingBox as Box3).applyMatrix4(mesh.matrixWorld)
  }
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  return target.copy(mesh.geometry.boundingBox as Box3).applyMatrix4(mesh.matrixWorld)
}

/** Whether a mesh is drawn, as its record for the rays reads it. */
function isShown(mesh: Mesh): boolean {
  for (let up: Object3D | null = mesh; up; up = up.parent) if (!up.visible) return false
  return true
}

/** A changed region widened by FAST_REGION_MARGIN, or the whole volume when it holds it. */
const widened = (region: Box3): Box3 => (region.containsBox(EVERYWHERE) ? EVERYWHERE.clone() : region.expandByScalar(FAST_REGION_MARGIN))

interface Kernels {
  /** the buffers the trace was built around (see traceKey): it is built again only when one of them is replaced */
  key: string
  trace: ComputeNode
  sky: Node & { value: Texture }
  blend: ComputeNode
  copyIrradiance: ComputeNode
  copyDistance: ComputeNode
  /** compiled (see buildKernels): until then the probes keep what they have */
  ready: boolean
}

interface NodeLibraryLike {
  materialNodes: Map<string, unknown>
}

/** The two material classes a system puts in three's node library (see ddgiMaterialClasses). */
type MaterialClasses = { standard: unknown; physical: unknown }

/**
 * Per node library (one per renderer): three's own classes, taken the first time any system installs its own, and
 * the systems whose classes are installed, the last one's in the library. Kept here, not in each system: a system
 * turned off and still leaving (see leave) can outlive the next one's start, and a system's own copy of "what was
 * there before" would then be the other system's classes, which it would write back over the live ones.
 */
const libraries = new WeakMap<NodeLibraryLike, { originals: MaterialClasses; installed: MaterialClasses[] }>()

/** The library holds the last installed system's classes, or three's own when none is installed. */
function applyClasses(library: NodeLibraryLike, entry: { originals: MaterialClasses; installed: MaterialClasses[] }) {
  const live = entry.installed[entry.installed.length - 1] ?? entry.originals
  // NodeLibrary.addMaterial refuses to replace a type it has, so its map is set directly.
  library.materialNodes.set('MeshStandardMaterial', live.standard)
  library.materialNodes.set('MeshPhysicalMaterial', live.physical)
}

/** What the page tells the system: the house, the camera, and whether a pointer or a key is being held. */
export interface DDGISources {
  content: () => Object3D | null
  camera?: () => Camera | null
  /** a pressed pointer or a repeating key: an edit seen now may be a drag, so it waits for the scene to settle */
  inputHeld?: () => boolean
  /** v55: whether a pressed pointer has just moved */
  handMoving?: () => boolean
  /** v55: when something of the house was last drawn changed (performance.now()) */
  changedAt?: () => number
  /** v54: writes which probes of this layout stand in a room (1) and which out of doors (0); absent = none does */
  rooms?: (layout: ProbeLayout, into: Float32Array) => void
  /** v57: how large the lawn is that the lowest probes stand on; absent = as a new project's */
  lot?: () => Lot
}

const noCamera = () => null
const notHeld = () => false
const neverChanged = () => -Infinity
const noRooms = () => {}
const newLot = () => DEFAULT_LOT
/** no signature of a scene: what the rays trace was read while a mesh stood elsewhere than the rebuild began with (seeMoved) */
const MOVED = 'moved'
const NO_BUILD = { signature: '', changedAt: 0 }
const NO_SOURCES = { camera: noCamera, inputHeld: notHeld, handMoving: notHeld, changedAt: neverChanged, rooms: noRooms, lot: newLot }

/** A material the probes light: three's standard and physical materials, unless it has an environment of its own. */
function takesProbes(material: Material): boolean {
  const lit = material as Material & { isNodeMaterial?: boolean; envMap?: unknown }
  return !lit.isNodeMaterial && !lit.envMap && (material.type === 'MeshStandardMaterial' || material.type === 'MeshPhysicalMaterial')
}

const materialsOf = (mesh: Mesh): Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter(Boolean)

/**
 * The compile-ahead copy of a material the probes light, keyed as the material itself is once marked in place (the
 * switch's mark): three keys a shader by the values of the material's own properties in order, and by its
 * onBeforeCompile (RenderObject.getMaterialCacheKey). clone() leaves out a glass lens's marks and hook, which the
 * material has before its probe mark, so they go on first (copyLens) and the probe mark last. In the other order a lens
 * glass's copy compiled a shader the glass never used (review of the glass lens, 2026-12-17).
 */
export function probeMarkedCopy(material: Material, volume: string): Material {
  // v40: a catalog texture's node slots, which clone() leaves out (nodeSlots.ts), before the probe mark too.
  const copy = ownCopy(material)
  ;(copy as unknown as Record<string, unknown>)[PROBE_MARK] = volume
  return copy
}

/**
 * Roughly the key of the shader a mesh casts its shadow with: three keys it by the geometry's attributes, the
 * instancing and receiveShadow (the shadow material is the same for all), and the key does not change when the
 * material is marked.
 */
function shadowKey(mesh: Mesh): string {
  const geometry = mesh.geometry
  const attributes = Object.keys(geometry.attributes).sort().join(',')
  const instanced = (mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh ? 'i' : ''
  return attributes + '|' + (geometry.index ? 'x' : '') + instanced + (mesh.receiveShadow ? 'r' : '') + (Object.keys(geometry.morphAttributes).length ? 'm' : '')
}

/**
 * The meshes in the order the switch makes their render data again, `batch` a frame, with the meshes that share a
 * shadow shader spread over the batches. Making a mesh's render data again frees its shadow draw's too, and three
 * frees a shader no render data uses: a batch holding every mesh with one shadow shader would see it freed before
 * the frame draws them, and compiled again in that frame. Spread, some keep it while the others are made again.
 */
function spreadByShadowKey(meshes: Mesh[], batch: number): Mesh[] {
  const count = Math.max(2, Math.ceil(meshes.length / batch))
  const batches: Mesh[][] = Array.from({ length: count }, () => [])
  const groups = new Map<string, Mesh[]>()
  for (const mesh of meshes) {
    const key = shadowKey(mesh)
    const group = groups.get(key)
    if (group) group.push(mesh)
    else groups.set(key, [mesh])
  }
  let next = 0
  for (const group of groups.values()) {
    for (const mesh of group) {
      batches[next % count].push(mesh)
      next++
    }
  }
  return batches.flat()
}

/**
 * Has three make the mesh's render data again at its next draw, with its materials' shader keys as they are now:
 * the object's dispose event is what three's render data listens for to free itself; nothing else of the mesh goes.
 */
function refreshMesh(mesh: Object3D) {
  ;(mesh as unknown as { dispatchEvent(event: { type: string }): void }).dispatchEvent({ type: 'dispose' })
}

const shapeKeyOf = (mesh: Object3D) => String(mesh.userData.shapeKey)

/** three frees what it made for them; not while a compile that is lost may still come back and go on with it. */
function letGoOf({ meshes, materials }: { meshes: readonly Object3D[]; materials: readonly Material[] }) {
  onceNoneIsLost(() => {
    for (const mesh of meshes) refreshMesh(mesh)
    for (const material of materials) material.dispose()
  })
}

/** How far the first and the last probe of each axis stand from where they stood: every other's way lies between. */
function moveOf(from: ProbeLayout, to: ProbeLayout): { first: Vector3; last: Vector3 } {
  const end = ({ origin, spacing, counts }: ProbeLayout) => new Vector3(...counts).subScalar(1).multiply(spacing).add(origin)
  const apart = (a: Vector3, b: Vector3) => new Vector3(Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z))
  return { first: apart(from.origin, to.origin), last: apart(end(from), end(to)) }
}

/** The next frame of the page (a timer where there are no frames, as in tests). */
const nextFrame = (callback: () => void) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(callback)
  else setTimeout(callback, 16)
}

export class DDGISystem implements GlassHost {
  readonly uniforms: VolumeUniforms = volumeUniforms()
  readonly maps = new ProbeMaps()
  readonly volume = new DDGIVolume(this.maps, this.uniforms)
  private readonly materialClasses = ddgiMaterialClasses(this.volume)
  /** until the first scene check, a small grid round the centre */
  layout: ProbeLayout = probeLayout(new Box3())
  raysPerProbe = DEFAULT_RAYS
  enabled = false
  /** how many more pictures the next batch may wait (refreshBatch) */
  private batchWait = 0
  frames = 0
  resets = 0
  bvhBuilds = 0
  lastBvhMs = 0
  lastBvhBlockMs = 0
  traceBuilds = 0
  giMeshCount = 0
  lastError: string | null = null
  /** the blend's time constants (s) and windows (ms), tunable from the hook */
  tauFast = TAU_FAST_S
  tauSlow = TAU_SLOW_S
  tauSun = TAU_SUN_S
  tauJump = TAU_JUMP_S
  /** the tau of the sun blend open now (tauSun or tauJump) */
  private sunTau = TAU_SUN_S
  fastWindowMs = FAST_WINDOW_MS
  sunWindowMs = SUN_WINDOW_MS
  holdShare = FAST_HOLD_SHARE
  lastHysteresis = 0
  /** the materials take the probes (see engage) */
  engaged = false
  /** during the fast window the probes trace this many times their rays (FAST_RAY_FACTOR) */
  fastRayFactor = FAST_RAY_FACTOR
  /** the lamps the trace lit its hits with this frame */
  lampCount = 0
  /** frames in which LightPool moved a light to another fixture because the view moved (see followLamps) */
  lampSwaps = 0
  /** the lit materials' shaders with the probes have been compiled ahead for this turning on (see compileAhead) */
  compiled = false
  /** how long the last compile ahead took (ms) */
  lastCompileMs = 0

  /** sized for the fast window's rays (FAST_RAY_FACTOR) */
  private rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * rayCapacity(DEFAULT_RAYS, FAST_RAY_FACTOR) * 4), 4)
  private readonly lamps = lampBuffer()
  private bvh: GIBVH | null = null
  /** per BVH object, kept across rebuilds (grown with headroom when an edit adds objects), like the BVH's buffers */
  private surfaces: StorageBufferAttribute | null = null
  private surfacesGeneration = 0
  private kernels: Kernels | null = null
  private blends: Pick<Kernels, 'blend' | 'copyIrradiance' | 'copyDistance'> | null = null
  private building = false
  /** what the BVH was last built from */
  private signature = ''
  /** a different signature seen, and since when it has stayed the same */
  private pending: { signature: string; since: number; quick: boolean } | null = null
  /** when the scene last changed (a signature not seen before) */
  private lastChangeAt = -Infinity
  /** each traced mesh as the last rebuild saw it, to find the region an edit changed */
  private records = new Map<Mesh, MeshRecord>()
  private traced: Mesh[] = []
  private lastCheck = -Infinity
  /** the first frame after the probes move writes straight in: what they had was for other places */
  private fresh = true
  /** the blend's own clock (s): the sum of the frame times it blended with, so an override (setDtOverride) runs it too */
  private clock = 0
  /** v51: seconds since the probes were last traced, frame by frame: no environment, no BVH or no kernels yet */
  private waited = 0
  /** the clock time of the last edit's reset, and the probes it covers (EVERYWHERE for the whole volume) */
  private fastStart = -Infinity
  /** the clock time of the last move of the grid the probes kept their light in (see carries) */
  private movedAt = -Infinity
  private readonly fastRegion = new Box3()
  /** v51: the part of fastRegion an edit changed, without the lamps and the light's catch-up (see extraRays) */
  private readonly changed = new Box3()
  /** whose the open fast window is: an edit's (fastWindowMs, holdShare), a lamp's or a sun catch-up's (see reset) */
  private fastKind: FastKind = 'edit'
  /** the clock time of the last change of the sun or the lamps */
  private sunStart = -Infinity
  /** the clock time of a drag's last small sun step, until the probes have caught up with it (see SUN_PAUSE_S) */
  private sunDragAt: number | null = null
  /** the clock time the probes have blended since the first build after enabling; the materials switch after fastWindow */
  private warm = 0
  private lastFrameAt: number | null = null
  private dtOverride: number | null = null
  private disposed = false
  private sun: DirectionalLight | null = null
  private lastToSun = new Vector3(0, 1, 0)
  private lastSunRadiance = new Vector3(-1, -1, -1)
  private lastRotation = ''
  /** v50: whether the map last read was made for Walk */
  private lastWalking: boolean | null = null
  private lampLights: PointLight[] = []
  /** each pool light's lamp as the trace last had it (see sameLamp), while it is lit */
  private readonly lampsBefore = new Map<PointLight, Float32Array>()
  private readonly lampsSeen = new Set<PointLight>()
  /** where this frame's lamp changes light the house (followLamps) */
  private readonly lampChange = new Box3()
  private readonly fills = new Map<HemisphereLight, number>()
  private sources: Required<DDGISources>
  /** where turning on or off has got to (see advanceSwitch and leave) */
  private phase: 'off' | 'warming' | 'switching' | 'on' | 'leaving' = 'off'
  /** the materials marked for the probes, each with its version when marked */
  private readonly marked = new Map<Material, number>()
  /** the meshes drawn with a marked material since turning on, whose render data turning off makes again */
  private readonly touched = new Set<Mesh>()
  /** the meshes whose render data the switch is still to make again, a batch a frame */
  private refreshing: Mesh[] = []
  private compiling = false
  /** v55: the scene as the last rebuild left it and when it had changed, if it did meanwhile, until it is looked at again (checkScene) */
  private lastBuild = NO_BUILD
  /**
   * counts the turnings on and off (and dispose): a compile ahead belongs to the turning on it started in, and one
   * still running after an Off (and maybe an On again) is stale: it neither marks the compile done nor starts a switch
   */
  private compileGeneration = 0
  /** the compile ahead running now, settled (never rejects); what it draws with is freed only after it */
  private compileRun: Promise<void> | null = null
  /** dispose once the switch back to v28 is done (see disposeOnceOff) */
  private disposeWhenOff = false
  private proxies: { v28: Scene; probes: Scene; shapes?: Scene } | null = null
  private compileTarget: RenderTarget | null = null
  private copies: { meshes: Object3D[]; materials: Material[] } | null = null
  /** v40: compileShapes' copies, freed with the compile ahead's; and the shapes they were made for since turning on */
  private shapeCopies: { meshes: Object3D[]; materials: Material[] } = { meshes: [], materials: [] }
  private shapeKeys = new Set<string>()
  /** v57: what is in the hand as the probes will light it, to be made before the switch marks it */
  private handLater: Mesh[] = []
  /** v57: those of them that failed once: each waits for one more turn, and no more (makeLater) */
  private readonly askedAgain = new WeakSet<Mesh>()
  /** v57: how many hold the light's turning on back for what is in the hand (holdForHand) */
  private handHolds = 0
  /** v57: whether this turning on's compile ahead has ended, however it did (`compiled` says that it went well) */
  private aheadEnded = false
  /** v35: the traced glass, called at fixed points (GlassClient in glass/contract.ts) */
  private glass: GlassClient | null = null
  /** v35: traced glass wanted: rebuilds include the glass proxy, the shading buffer and the glass records */
  private glassWanted = false
  /** v35: the giMeshes half of the signature the live BVH was built from (a change only of glass leaves it) */
  private giSignature = ''
  /** v35: the pictures of the maps as texture layers (P2), for the hit records */
  private layers: TextureLayers = noLayers
  /** the layer each record held, kept while a map refills; it belongs to one TextureLayers and goes with it */
  private layerMemory = layerMemory()
  /** v35: the glass as the live BVH has it: built with glass wanted, its proxy (null in a scene without glass) */
  private liveGlass: { proxy: GlassProxy | null; hitCapacity: number; paneCapacity: number; records: Float32Array } | null = null
  /** v35: paneKey to its mesh's first pane index in the live proxy */
  private livePanes = new Map<string, number>()
  private glassViews: GlassViews | null = null
  private glassUniforms: Pick<GlassViews, 'proxyObject' | 'paneBase'> | null = null
  /** v35: hit records that hold their mean colour (a picture that cannot be read), and that keep a layer while theirs fills */
  flatRecords = 0
  heldRecords = 0
  /** v35: how long the last proxy merge took (ms) */
  lastProxyMs = 0
  /**
   * v36 (SPEC v36 rule 9 c): what the surfaces and the hit records were last written from (surfaceSignature; for the
   * glass records, with the layers and the panes' materials: glassSource), so a scene check that finds the same writes
   * neither; and how many times a check has written them (their walk over every record: a facade's thousands of
   * instances).
   */
  private surfacesFrom = ''
  private glassFrom = ''
  surfaceRefreshes = 0

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    content: DDGISources | (() => Object3D | null),
  ) {
    this.sources = { ...NO_SOURCES, ...(typeof content === 'function' ? { content } : content) }
    this.applyLayout(this.layout)
  }

  /**
   * v35: the traced glass this system calls from now on (null: none). The client's frame() runs each traced frame after
   * the switch step, beforeLeave() when turning off (before probeShare 0, in the same call), afterEngage() when the
   * switch reaches 'on', dispose() when this system is freed. Attaching does not free a client attached before.
   * `layers` (P2's textureLayers) give the hit records their maps' layers; the records are written again at every
   * scene check, so a layer that lands reaches them within CHECK_MS. A client attached while Bounced light is already
   * on is not told afterEngage (it reads `engaged`).
   */
  attachGlass(client: GlassClient | null, layers: TextureLayers = noLayers) {
    this.glass = client
    // A held record keeps its last layer while its map refills: a number from other layers would name another picture.
    if (layers !== this.layers) this.layerMemory = layerMemory()
    this.layers = layers
    // The records are written again at the next check, against these layers.
    this.glassFrom = ''
  }

  /** GlassHost: DDGI's lamp buffer as the trace has it this frame (8 floats a lamp, lampCount of them lit). */
  get lampData(): Float32Array {
    return this.lamps.array as Float32Array
  }

  /**
   * GlassHost (design A6): from the next rebuild the BVH holds the glass proxy and the glass buffers (an incremental
   * rebuild if one is live: a change of glass only, which resets no probes), or no longer does. While Bounced light is
   * off nothing is built; its first build then includes them.
   */
  setGlassWanted(on: boolean) {
    if (on === this.glassWanted) return
    this.glassWanted = on
    // Seen at the next frame's check rather than up to CHECK_MS later.
    this.lastCheck = -Infinity
  }

  /**
   * GlassHost: what the glass rays bind, while the live BVH was built with glass wanted (its proxy holds every pane; a
   * scene without glass has none, and proxyObject is then 0xffffffff); null otherwise. The same object while the glass
   * buffers live (their nodes stay, grown in place); a new one once they are made again (wanted again after a rebuild
   * without, or a new BVH after a failed build), which a shader built on the old one must follow.
   */
  views(): GlassViews | null {
    const bvh = this.bvh
    if (!bvh?.ready || !this.liveGlass) return null
    const glass = bvh.glassViewOf()
    const glassData = bvh.keptNode('glassData')
    const shading = bvh.keptNode('shading')
    if (!glass || !glassData || !shading) return null
    if (this.glassViews?.glass !== glass) {
      this.glassViews = {
        glass,
        ...this.glassUniformsOf(),
        glassData: glassData as unknown as GlassViews['glassData'],
        shading: shading as unknown as GlassViews['shading'],
      }
    }
    return this.glassViews
  }

  /** The glass views' uniforms, made once (when glass is first wanted) and set where the records are written. */
  private glassUniformsOf(): Pick<GlassViews, 'proxyObject' | 'paneBase'> {
    this.glassUniforms ??= { proxyObject: uniform(NO_OBJECT, 'uint').setGroup(renderGroup), paneBase: uniform(0, 'uint').setGroup(renderGroup) }
    return this.glassUniforms
  }

  /**
   * GlassHost: the first pane index in the live proxy of the mesh's paneKey (unitDataOf), one Map lookup; an instanced
   * mesh's instance i is that plus i. -1 without unit data or for a paneKey the live proxy does not have.
   */
  paneIndex(mesh: Object3D): number {
    const key = unitDataOf(mesh)?.paneKey
    return key === undefined ? -1 : (this.livePanes.get(key) ?? -1)
  }

  /**
   * GlassHost: these meshes' render data made again on the switch's queue, SWITCH_BATCH a frame (hidden ones at once);
   * at once while Bounced light is off, when there are no traced frames to do it in.
   */
  queueRefresh(meshes: Iterable<Mesh>) {
    const set = new Set(meshes)
    if (this.phase === 'off') {
      for (const mesh of set) refreshMesh(mesh)
      return
    }
    this.lineUp(set)
  }

  /**
   * GlassHost: runs `task` once no other compile ahead is running (DDGI's own, or an earlier task), and holds DDGI's back
   * while it runs: two at once would share the renderer's compile state. Settles as the task does.
   */
  async runCompile(task: () => Promise<void>): Promise<void> {
    while (this.compiling) await (this.compileRun ?? nextTask())
    if (this.disposed) return
    this.compiling = true
    const run = Promise.resolve().then(task)
    const settled = run.then(
      () => undefined,
      () => undefined,
    )
    this.compileRun = settled
    try {
      await run
    } finally {
      if (this.compileRun === settled) this.compileRun = null
      this.compiling = false
    }
  }

  /**
   * GlassHost: one compile of `root` through `proxy` as the compile ahead does it (the scene's environment, fog and
   * lights in three's order, the effects' target, a camera framing the house). Nothing without a camera or three's
   * compile. Run it inside runCompile. Tells whether it ran.
   */
  async compileInto(root: Object3D, proxy: Scene): Promise<boolean> {
    const camera = this.sources.camera()
    const renderer = this.renderer as unknown as Partial<CompilingRenderer>
    if (!camera || typeof renderer.compileAsync !== 'function' || this.disposed) return false
    this.compileTarget ??= compileTarget()
    return compileThrough(renderer as CompilingRenderer, this.scene, this.compileTarget, root, framingCamera(camera, this.sources.content()), proxy, sceneLights(this.renderer, this.scene), () => this.enabled && !this.disposed)
  }

  /**
   * v40 (SPEC v40 rule 7): compiles ahead, while on, the probe shaders of materials not drawn yet. `root` holds copies of
   * real meshes, placed where those are, each wearing the material it is about to wear and keyed by `userData.shapeKey`;
   * each material is probe-marked as followMaterials will mark it, and the whole goes through the compile ahead's path.
   * A key already compiled since turning on is skipped; a key counts as compiled once its compile has ended. The copies
   * stay until turned off, as the compile ahead's do.
   * v57 (SPEC v57 rule 56): what is in the hand (`inHand`) is made while the light is being turned on too, and the switch
   * waits for it (holdForHand). Hands back whether they are made: false once turned off.
   */
  async compileShapes(root: Group, inHand = false): Promise<boolean> {
    // Never inside a frame (see advanceSwitch).
    if (inHand) await nextTask()
    // Turning on, the compile ahead copies the scene as it is and the switch marks what it copied: a material let go
    // meanwhile would build its probes' shader in a frame. It waits, a frame at a time, until the probes are on (and
    // compiles) or off.
    while (this.enabled && !this.disposed && !this.makesNow(inHand)) await new Promise((resolve) => requestAnimationFrame(resolve))
    return this.enabled && !this.disposed && (await this.makeShapes(root))
  }

  /**
   * v57: what is in the hand has more to make: the light being turned on begins nothing of its own until the way out
   * handed back is called, or its turn is over (handsTurn). Held over all of its asks, or the compile ahead would slip
   * in between two of them and the rest would wait for the whole of it.
   */
  holdForHand(): () => void {
    let held = true
    this.handHolds++
    return () => {
      if (held) this.handHolds--
      held = false
    }
  }

  private makesNow(inHand: boolean): boolean {
    return this.phase === 'on' || (inHand && (this.phase === 'switching' || (this.phase === 'warming' && this.handsTurn())))
  }

  /** v57: whether the light still waits for what is in the hand: not without end, however much there is of it. */
  private handsTurn(): boolean {
    return this.warm < this.fastWindowMs / 1000 + HANDS_TURN_S
  }

  private async makeShapes(root: Group): Promise<boolean> {
    let made = false
    await this.runCompile(async () => {
      if (!this.enabled || this.disposed) return
      const known = new Set([...this.shapeKeys, ...this.handLater.map(shapeKeyOf)])
      const now: Mesh[] = []
      const add = (to: Mesh[], mesh: Mesh, key: string, dressed: (material: Material) => Material) => {
        if (known.has(key)) return
        known.add(key)
        const own = (material: Material) => {
          const copy = dressed(material)
          this.shapeCopies.materials.push(copy)
          return copy
        }
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material)
        mesh.userData = { shapeKey: key }
        to.push(mesh)
        this.shapeCopies.meshes.push(mesh)
      }
      for (const child of [...root.children]) {
        const mesh = child as Mesh
        const key = shapeKeyOf(mesh)
        // A line is never lit by the probes (giMeshes).
        const lit = (material: Material) => mesh.isMesh && takesProbes(material)
        // Until the switch marks it, it is drawn as without the probes: that first, or a click at once comes before both are made.
        const before = this.phase === 'warming' && materialsOf(mesh).some(lit)
        if (before) add(now, mesh.clone(false) as Mesh, `plain ${key}`, ownCopy)
        add(before ? this.handLater : now, mesh, key, (material) => (lit(material) ? probeMarkedCopy(material, this.volume.uuid) : ownCopy(material)))
      }
      made = await this.compileSorts(now)
    })
    return made
  }

  /** Whether they are made and still here. */
  private async compileSorts(meshes: readonly Mesh[]): Promise<boolean> {
    if (meshes.length === 0) return true
    const turn = this.compileGeneration
    const group = new Group()
    group.matrixWorldAutoUpdate = false
    group.children.push(...meshes)
    this.proxies ??= { v28: new Scene(), probes: new Scene() }
    this.proxies.shapes ??= new Scene()
    // Turned off meanwhile, and maybe on again: they went with the other copies (releaseCopies).
    if (!(await this.compileInto(group, this.proxies.shapes)) || turn !== this.compileGeneration) return false
    for (const mesh of meshes) this.shapeKeys.add(shapeKeyOf(mesh))
    return true
  }

  /**
   * What the hand needs once the switch marks it, made by `make`, which tells whether it did. What fails waits for one more turn, unless
   * the light has waited for the hand long enough: it is made as it is drawn then.
   */
  private async makeLater(make: (later: readonly Mesh[]) => Promise<boolean>): Promise<void> {
    const turn = this.compileGeneration
    const later = this.handLater
    this.handLater = []
    try {
      if ((await make(later)) && turn === this.compileGeneration) for (const mesh of later) this.shapeKeys.add(shapeKeyOf(mesh))
    } catch (error) {
      if (turn === this.compileGeneration && this.handsTurn()) this.handLater.push(...later.filter((mesh) => !this.askedAgain.has(mesh)))
      for (const mesh of later) this.askedAgain.add(mesh)
      throw error
    }
  }

  /** The house, the camera and the input state to follow from now on (a remount hands its own). */
  /**
   * Frees everything once turned off and back to v28's shaders: at once if it is there already, else after the last
   * batch (see leave), so letting go of the system does not draw every mesh's render data again in one frame.
   */
  disposeOnceOff() {
    if (this.enabled) this.setEnabled(false)
    if (this.phase === 'off') this.dispose()
    else this.disposeWhenOff = true
  }

  setSources(sources: DDGISources) {
    this.sources = { ...NO_SOURCES, ...sources }
  }

  get probes(): number {
    return this.layout.counts[0] * this.layout.counts[1] * this.layout.counts[2]
  }

  /**
   * Back to the quick blend for a window of the blend's clock: the scene changed (in `region`, or anywhere), for
   * fastWindowMs; a lamp, for LAMP_WINDOW_MS; the sun caught up with, for SUN_CATCH_UP_MS. A second reset while the
   * window is open widens the region.
   */
  reset(region: Box3 = EVERYWHERE, kind: FastKind = 'edit') {
    const open = this.fastOpen()
    if (open && !this.fastRegion.isEmpty()) this.fastRegion.union(region)
    else this.fastRegion.copy(region)
    if (!open) this.changed.makeEmpty()
    if (kind === 'edit') this.changed.union(region)
    // A window still open keeps the stronger kind: a lamp's (all quick, longest), then an edit's, then a catch-up's.
    if (!open || FAST_RANK[kind] >= FAST_RANK[this.fastKind]) this.fastKind = kind
    this.fastStart = this.clock
    this.resets++
  }

  /**
   * The whole volume takes the catch-up blend (SUN_CATCH_UP_MS): a sun drag has stopped, or the sun jumped. An edit's
   * or a lamp's window still open stays one (its region is everywhere now, and its quick blend holds longer).
   */
  private catchUp() {
    this.reset(EVERYWHERE, 'catchUp')
  }

  private fastOpen(): boolean {
    return this.clock - this.fastStart < this.fastWindowS()
  }

  /** How long the open fast window lasts (s): an edit's, or a sun drag's catch-up. */
  private fastWindowS(): number {
    return (this.fastKind === 'catchUp' ? SUN_CATCH_UP_MS : this.fastKind === 'lamp' ? LAMP_WINDOW_MS : this.fastWindowMs) / 1000
  }

  /** The sun, a lamp or the sky changed: a sun blend for sunWindowMs (see TAU_SUN_S and TAU_JUMP_S). */
  private lightStep(jump = true) {
    this.sunStart = this.clock
    this.sunTau = jump ? this.tauJump : this.tauSun
    if (!jump) this.sunDragAt = this.clock
    this.resets++
  }

  setRaysPerProbe(n: number) {
    if (!Number.isFinite(n) || n <= 0) return
    const rays = Math.max(1, Math.min(MAX_RAYS, Math.round(n)))
    if (rays === this.raysPerProbe) return
    this.raysPerProbe = rays
    // Every pass reads the ray buffer, so all of them are made again around the new one, and the old one is freed.
    this.disposeKernels()
    this.rays.dispose()
    this.rays = new StorageBufferAttribute(new Float32Array(MAX_PROBES * rayCapacity(rays, this.fastRayFactor) * 4), 4)
    this.reset()
  }

  setBlendTimes(times: BlendTimes) {
    if (times.holdShare !== undefined && Number.isFinite(times.holdShare) && times.holdShare >= 0 && times.holdShare <= 1) {
      this.holdShare = times.holdShare
    }
    // A window of 0 would close the quick blend before its first frame, and a tau of 0 divides by zero.
    const positive = (value: number | undefined) => value !== undefined && Number.isFinite(value) && value > 0
    if (positive(times.tauFast)) this.tauFast = times.tauFast as number
    if (positive(times.tauSlow)) this.tauSlow = times.tauSlow as number
    if (positive(times.tauSun)) this.tauSun = times.tauSun as number
    if (positive(times.tauJump)) this.tauJump = times.tauJump as number
    // The windows are read against the time they opened, so a shorter one also shortens one already open.
    if (positive(times.fastWindowMs)) this.fastWindowMs = times.fastWindowMs as number
    if (positive(times.sunWindowMs)) this.sunWindowMs = times.sunWindowMs as number
  }

  setFastRayFactor(factor: number) {
    if (!Number.isFinite(factor) || factor <= 0) return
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
    if (ms === null) this.dtOverride = null
    else if (Number.isFinite(ms) && ms > 0) this.dtOverride = ms
  }

  /** 0 is allowed: a black sky (the rays that miss bring no light), which a dev may want to see the bounce alone. */
  setSkyIntensity(value: number) {
    if (!Number.isFinite(value) || value < 0) return
    this.uniforms.skyIntensity.value = value
    this.uniforms.raySkyIntensity.value = value
    this.reset()
  }

  /** Dev switch: the reflections dimmed indoors by the probes (on, the default) or left as the open sky's (off). */
  setReflectionOcclusion(on: boolean) {
    this.uniforms.reflectionOcclusion.value = on ? 1 : 0
  }

  /**
   * On: the probes start building and blending at once, and the lit materials' shaders with the probes are compiled
   * in the background, but the scene stays exactly as v28 draws it until both are done (see advanceSwitch); a first
   * build that fails leaves it so. Off: exactly v28's picture again at once, and its shaders back over the next few
   * frames (see leave); the system keeps its buffers, so turning it on again is quick.
   */
  setEnabled(on: boolean) {
    if (on === this.enabled || (on && this.disposed)) return
    this.enabled = on
    this.compileGeneration++
    if (on) {
      this.disposeWhenOff = false
      // What the maps hold is from before (or nothing): the first blend writes straight in, and the materials wait for
      // a whole fast window of blending again, and for a compile for what the scene is now.
      this.fresh = true
      this.warm = 0
      this.sunDragAt = null
      this.lastFrameAt = null
      this.compiled = false
      this.aheadEnded = false
      this.phase = 'warming'
      this.reset()
      this.installClasses()
    } else {
      this.leave()
    }
  }

  /**
   * The library hands out the classes from now on. They take the probes only for a material marked for them (see
   * ddgiMaterialClasses), so for every other material they build exactly three's shaders.
   */
  private installClasses() {
    const library = (this.renderer as unknown as { library?: NodeLibraryLike }).library
    if (!library) return
    let entry = libraries.get(library)
    if (!entry) {
      entry = {
        originals: { standard: library.materialNodes.get('MeshStandardMaterial'), physical: library.materialNodes.get('MeshPhysicalMaterial') },
        installed: [],
      }
      libraries.set(library, entry)
    }
    entry.installed = entry.installed.filter((classes) => classes !== this.materialClasses)
    entry.installed.push(this.materialClasses)
    applyClasses(library, entry)
  }

  /** This system's classes out of the library: the live system's (if another is on) or three's own go back. */
  private restoreClasses() {
    const library = (this.renderer as unknown as { library?: NodeLibraryLike }).library
    const entry = library && libraries.get(library)
    if (!library || !entry || !entry.installed.includes(this.materialClasses)) return
    entry.installed = entry.installed.filter((classes) => classes !== this.materialClasses)
    applyClasses(library, entry)
  }

  /** Runs once the compile ahead running now has settled (at once if none is). */
  private afterCompile(callback: () => void) {
    if (this.compileRun) void this.compileRun.then(callback)
    else callback()
  }

  /**
   * Turning on, after the warm-up, in steps:
   * 1. the shaders are compiled ahead (compileAhead), in the background;
   * 2. every lit material is marked for the probes (PROBE_MARK), which changes its shader's key but nothing drawn:
   *    three keeps each mesh's render data, made with the old key, until the material changes. The meshes' render
   *    data is then made again a batch at a time (SWITCH_BATCH meshes, BATCH_WAIT frames), finding the new shaders
   *    compiled; probeShare is still 0, so they draw exactly as before. Making it again for every mesh of the 40-room
   *    house in one frame cost about 80 ms, and 50 is the line;
   * 3. with every mesh done, probeShare goes to 1 and the hemisphere off, in one frame: the probes' light.
   * Done only once the probes have blended for a fast window after the first build: switching before, the house would
   * lose its ambient light and reflections for about half a second while the maps were still empty.
   */
  private advanceSwitch() {
    if (this.phase === 'warming') {
      if (this.warm < this.fastWindowMs / 1000) return
      if (this.aheadEnded) return this.switchAfterHand()
      const camera = this.sources.camera()
      const renderer = this.renderer as unknown as Partial<CompilingRenderer>
      // Without a camera or three's compile (a test's stub renderer) there is nothing to compile ahead.
      if (!camera || typeof renderer.compileAsync !== 'function') {
        this.startSwitch()
      } else if (!this.compiling && !this.handGoesFirst()) {
        // A compile from an earlier turning on that is still running holds this one back (`compiling`) until it ends:
        // two at once would share the renderer's compile state.
        this.compiling = true
        const generation = this.compileGeneration
        const current = () => !this.disposed && this.enabled && generation === this.compileGeneration
        const start = performance.now()
        // Started in a task of its own, never inside a frame: compileAsync returns at its first await with its
        // compile state still set on the renderer (a microtask later it is cleared), so the rest of the frame would
        // draw the page through the compile's render context, making every object's render data again (about 60 ms).
        this.compileRun = nextTask()
          .then(() => (current() ? this.compileAhead(camera, current) : undefined))
          .then(() => {
            if (!current()) return
            this.lastCompileMs = performance.now() - start
            this.compiled = true
          })
          .catch((error: unknown) => {
            // The switch then compiles as it goes: slower, but the picture is right.
            if (current()) this.fail(error)
          })
          .finally(() => {
            this.compiling = false
            this.compileRun = null
            // A stale compile (turned off, and maybe on again, since it began) starts nothing: the turning on now has
            // its own warm-up, and its own compile at the next frame after it.
            if (!current()) return
            this.aheadEnded = true
            if (this.phase === 'warming') this.switchAfterHand()
          })
      }
      return
    }
    if (this.phase !== 'switching') return
    this.followMaterials()
    if (this.refreshBatch()) return
    this.phase = 'on'
    this.engaged = true
    this.uniforms.probeShare.value = 1
    this.quietFills()
    this.glass?.afterEngage()
  }

  private handGoesFirst(): boolean {
    return this.handHolds > 0 && this.handsTurn()
  }

  /** v57: the switch marks what is in the hand with the rest: only once its shaders with the probes are made too. */
  private switchAfterHand() {
    if (this.handGoesFirst() || this.compiling) return
    if (this.handLater.length === 0) return this.startSwitch()
    // Never inside a frame (see advanceSwitch). One that fails is made as it is drawn.
    void this.runCompile(() => nextTask().then(() => this.makeLater((later) => this.compileSorts(later)))).catch((error: unknown) => this.fail(error))
  }

  /** Marks every lit material in the scene and lines up the meshes drawn with them (see advanceSwitch). */
  private startSwitch() {
    this.phase = 'switching'
    const meshes = new Set<Mesh>()
    this.scene.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh || !mesh.material) return
      let lit = false
      for (const material of materialsOf(mesh)) {
        if (!takesProbes(material)) continue
        lit = true
        this.mark(material)
      }
      if (lit) meshes.add(mesh)
    })
    this.lineUp(meshes)
  }

  /**
   * Off: probeShare 0 and the hemisphere back in the same frame (exactly v28's picture), the marks taken off, then
   * the meshes' render data made again a batch a frame, on the page's frames (the system's own frame() is no longer
   * called once the view unmounts). The classes and the compile's copies go once every mesh is done.
   */
  private leave() {
    this.phase = 'leaving'
    this.engaged = false
    // The traced glass goes back to today's look in this same frame, before the probes' light does.
    this.glass?.beforeLeave()
    this.uniforms.probeShare.value = 0
    for (const [light, intensity] of this.fills) light.intensity = intensity
    this.fills.clear()
    // A material whose version moved since it was marked (the look switch repaints them in place) has its meshes'
    // render data made again by three at their next draw anyway, with the mark gone.
    const meshes = new Set<Mesh>()
    for (const mesh of this.touched) {
      if (materialsOf(mesh).some((material) => this.marked.get(material) === material.version)) meshes.add(mesh)
    }
    for (const material of [...this.marked.keys()]) this.unmark(material)
    this.touched.clear()
    // Meshes still queued (a switch not finished, or a leave interrupted by an On) stay queued: lineUp keeps them.
    this.lineUp(meshes)
    const step = () => {
      // Turned on again: the warm-up goes on making the rest again (see frame), and the classes stay.
      if (this.phase !== 'leaving') return
      if (this.refreshBatch()) {
        nextFrame(step)
        return
      }
      // A frame after the last batch, once it has been drawn: until then the copies are what keeps v28's shaders
      // of the last meshes cached.
      this.phase = 'off'
      this.restoreClasses()
      // A compile ahead still running is building pipelines for the copies: they go once it has ended.
      this.afterCompile(() => {
        if (this.phase !== 'off' || this.disposed) return
        this.releaseCopies()
        if (this.disposeWhenOff) this.dispose()
      })
    }
    // The first batch waits for the next frame: turning off often comes with a heavy frame of its own (Plan's first
    // draw, a look's repaint), and v28's picture is already back through probeShare 0.
    if (this.refreshing.length === 0) step()
    else nextFrame(step)
  }

  /**
   * The meshes whose render data is to be made again: the ones drawn now go a batch a frame (refreshBatch); the
   * hidden ones at once, which costs nothing until they are drawn.
   */
  private lineUp(meshes: Set<Mesh>) {
    // The ones still queued from before keep their place in the queue's turn.
    for (const mesh of this.refreshing) meshes.add(mesh)
    const shown = new Set<Object3D>()
    this.scene.traverseVisible((object) => {
      shown.add(object)
    })
    const drawn: Mesh[] = []
    for (const mesh of meshes) {
      if (shown.has(mesh)) drawn.push(mesh)
      else refreshMesh(mesh)
    }
    this.refreshing = spreadByShadowKey(drawn, SWITCH_BATCH)
  }

  /** Makes the next SWITCH_BATCH meshes' render data again, once the last ones are drawn; returns whether it is still at it. */
  private refreshBatch(): boolean {
    if (this.batchWait > 0 && drawingAgain()) {
      this.batchWait -= 1
      return true
    }
    this.batchWait = 0
    const batch = this.refreshing.splice(0, SWITCH_BATCH)
    if (batch.length === 0) return false
    for (const mesh of batch) refreshMesh(mesh)
    // The outlines and the sun's shadows draw with render data of their own, which went too.
    renderDataLost()
    this.batchWait = BATCH_WAIT
    return true
  }

  /**
   * The material takes the probes' environment node (PROBE_MARK), under a shader key of its own. Its version is noted
   * again each time (followMaterials, before each draw): a change drawn since the mark (v35: the traced glass's own
   * marks, a repaint in place) made render data with the probes, which the leave must make again too.
   */
  private mark(material: Material) {
    if (!this.marked.has(material)) (material as unknown as Record<string, unknown>)[PROBE_MARK] = this.volume.uuid
    this.marked.set(material, material.version)
  }

  private unmark(material: Material) {
    delete (material as unknown as Record<string, unknown>)[PROBE_MARK]
    this.marked.delete(material)
  }

  /**
   * Each frame while switching or on: a lit material not seen before (an edit's new paint) is marked before it is
   * first drawn, so it is drawn with the probes from the start, and every mesh drawn with a marked material is noted,
   * for turning off. Takes about 0.1 ms for the 40-room house.
   */
  private followMaterials() {
    this.scene.traverseVisible((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh || !mesh.material) return
      let lit = false
      for (const material of materialsOf(mesh)) {
        if (!takesProbes(material)) continue
        lit = true
        this.mark(material)
      }
      if (lit) this.touched.add(mesh)
    })
  }

  /**
   * What has come into the scene is marked in every frame that is drawn, also in one that traces nothing (the trace is
   * being made again for a buffer that grew, or the page rests): three keeps the shader a mesh was first drawn with, so
   * a mark that came a few frames late was never seen, and what was placed then stayed without the probes' light.
   */
  private markNew() {
    if (this.phase === 'on' || this.phase === 'switching') this.followMaterials()
  }

  /** Forgets the noted meshes that have left the scene (an edit's old walls). */
  private pruneTouched() {
    for (const mesh of this.touched) if (!isWithin(mesh, this.scene)) this.touched.delete(mesh)
  }

  /** The frame time the blend uses (s): measured between frames, or the dev override, clamped to 0..MAX_DT_S. */
  private frameTime(now: number): number {
    const last = this.lastFrameAt
    this.lastFrameAt = now
    const ms = this.dtOverride ?? (last === null ? 1000 / 60 : now - last)
    return Math.min(MAX_DT_S, Math.max(0, ms / 1000))
  }

  /**
   * The time constants this frame (s): `rest` for the probes outside the edited region, `edited` inside it. After an
   * edit the quick tau holds for the first half of the fast window, then rises smoothly to the rest tau by its end, so
   * the probes keep more history (and flicker less) as they near their final light; the rest is the sun blend for a
   * while after the sun or a lamp changed, else the slow tau. v51: with nothing but the light changed, all over the
   * house and on screen, the quick tau is TAU_CATCH_UP_S.
   */
  private blendTimes(): { rest: number; edited: number; fast: boolean } {
    const rest = this.clock - this.sunStart < this.sunWindowMs / 1000 ? Math.max(this.sunTau, this.tauFast) : this.tauSlow
    const catchUp = this.fastKind === 'catchUp'
    const window = this.fastWindowS()
    const since = this.clock - this.fastStart
    if (!(since < window)) return { rest, edited: rest, fast: false }
    const hold = window * (catchUp ? SUN_CATCH_UP_HOLD : this.holdShare)
    const lightOnly = this.engaged && this.changed.isEmpty() && this.fastRegion.containsBox(EVERYWHERE)
    const quick = lightOnly ? Math.max(this.tauFast, TAU_CATCH_UP_S) : this.tauFast
    const edited = since < hold ? quick : quick * Math.pow(rest / quick, (since - hold) / Math.max(window - hold, 1e-6))
    return { rest, edited, fast: true }
  }

  /**
   * Where the probes trace the extra rays while a fast window is open (see EXTRA_RAYS_NEAR). While all of them catch up,
   * near the camera and where an edit was; not where lamps are, as night lights them all over the house. One box, as the
   * shaders take it, so a camera with no probe near it (Orbit) must not stretch the edit's. May be empty.
   */
  private extraRays(everywhere: boolean): Box3 {
    const camera = everywhere && this.engaged ? this.sources.camera() : null
    if (!camera) return this.fastRegion
    camera.getWorldPosition(_a)
    let reach = EXTRA_RAYS_NEAR
    const near = () => _box.setFromCenterAndSize(_a, _b.setScalar(2 * reach))
    while (this.probesIn(near()) > EXTRA_RAYS_PROBES) reach -= 0.25
    if (this.probesIn(near()) === 0) _box.makeEmpty()
    return _box.union(this.changed)
  }

  /** How many probes stand in a box. */
  private probesIn({ min, max }: Box3): number {
    const { origin, spacing, counts } = this.layout
    let n = 1
    for (let axis = 0; axis < 3; axis++) {
      const cell = (at: Vector3) => (at.getComponent(axis) - origin.getComponent(axis)) / spacing.getComponent(axis)
      n *= Math.max(0, Math.min(counts[axis] - 1, Math.floor(cell(max))) - Math.max(0, Math.ceil(cell(min))) + 1)
    }
    return n
  }

  /** v51: whether the probes have nothing left to catch up with, so that not tracing for a while changes no picture. */
  get settled(): boolean {
    if (!this.enabled || this.phase === 'off') return true
    if (this.phase !== 'on' || this.sunDragAt !== null || this.rebuildPending) return false
    return this.clock - Math.max(this.fastStart, this.sunStart) > SETTLED_S
  }

  /** v51: whether it has waited so long for what it traces that the page need not stay awake for it. */
  get stalled(): boolean {
    return this.waited > SETTLED_S
  }

  /** v51: a frame drawn without tracing. The time until the next traced one does not count, or that one would flicker. */
  pause(): void {
    this.lastFrameAt = null
    this.markNew()
  }

  /** One frame: check the scene now and then, follow the sun, the lamps and the environment, trace and blend. */
  frame() {
    if (!this.enabled) return
    this.markNew()
    // Turned on while still leaving: the meshes the leave had not reached yet are made again here, a batch a frame,
    // with the marks gone, before the switch lines them all up again.
    if (this.phase === 'warming' && this.refreshing.length > 0) this.refreshBatch()
    if (this.engaged) this.quietFills()
    // v35: the traced glass's refreshes (queueRefresh), a batch a frame once Bounced light is on.
    if (this.phase === 'on' && this.refreshing.length > 0) this.refreshBatch()
    const now = performance.now()
    const dt = this.frameTime(now)
    this.waited += dt
    if (now - this.lastCheck >= CHECK_MS) {
      this.lastCheck = now
      this.checkScene(now)
    }
    this.followSun()
    this.followLamps()
    this.followEnvironment()
    if (this.sunDragAt !== null && this.clock - this.sunDragAt >= SUN_PAUSE_S) {
      this.sunDragAt = null
      this.catchUp()
    }
    const environment = this.scene.environment
    // While a rebuild runs, the probes go on tracing the last BVH: its buffers change only when the new one is ready.
    if (!environment || !this.bvh?.ready || !this.surfaces) return
    if (this.kernels?.key !== this.traceKey()) this.buildKernels(environment)
    const kernels = this.kernels
    if (!kernels?.ready) return
    if (kernels.sky.value !== environment) kernels.sky.value = environment
    const mipmaps = (environment as Texture & { mipmaps?: unknown[] }).mipmaps
    const maxLod = Math.max(0, (mipmaps?.length ?? 1) - 1)
    this.uniforms.skyLevel.value = maxLod * SKY_ROUGHNESS * (2 - SKY_ROUGHNESS)

    const { rest, edited, fast } = this.blendTimes()
    if (!this.moveOpen()) this.stillGrid()
    const everywhere = fast && this.fastRegion.containsBox(EVERYWHERE)
    let hysteresis = Math.exp(-dt / (everywhere ? edited : rest))
    let fastHysteresis = Math.exp(-dt / edited)
    if (this.fresh) {
      hysteresis = 0
      fastHysteresis = 0
      this.fresh = false
    }
    this.clock += dt
    this.waited = 0
    const u = this.uniforms
    u.hysteresis.value = hysteresis
    u.fastHysteresis.value = fastHysteresis
    u.movedHysteresis.value = Math.min(hysteresis, Math.exp(-dt / Math.max(edited, TAU_CATCH_UP_S)))
    const extra = fast ? this.extraRays(everywhere) : null
    if (extra && !extra.isEmpty()) {
      u.fastMin.value.copy(extra.min)
      u.fastMax.value.copy(extra.max)
    } else {
      // An empty region: no probe is inside it.
      u.fastMin.value.set(1, 1, 1)
      u.fastMax.value.set(-1, -1, -1)
    }
    this.lastHysteresis = fast ? fastHysteresis : hysteresis
    // The edited region's probes trace fastRayFactor times their rays during the fast window, the rest their own (see
    // ddgiKernels' probeRays); a reset of the whole volume only twice, as it can be every probe's trace again: all of
    // them where they start from nothing (the first build, a new layout), those round the camera where only the light
    // changed (extraRays). v57: an edit of most of a large volume comes near that too (EDIT_RAYS_PROBES).
    const most = everywhere || !extra ? EVERYWHERE_RAY_FACTOR : Math.max(EVERYWHERE_RAY_FACTOR, EDIT_RAYS_PROBES / this.probesIn(extra))
    const factor = Math.min(this.fastRayFactor, most)
    const rays = fast ? rayCapacity(this.raysPerProbe, factor) : this.raysPerProbe
    // The passes take the counts from these uniforms (and the Fibonacci sets are made for them), so they can change per
    // frame.
    u.rayCount.value = rays
    u.baseRays.value = this.raysPerProbe
    randomRotation(u.rotation.value)

    const counts = passCounts(this.probes, rays)
    kernels.trace.count = counts.trace
    kernels.blend.count = counts.blend
    kernels.copyIrradiance.count = counts.copyIrradiance
    kernels.copyDistance.count = counts.copyDistance
    try {
      this.renderer.compute([kernels.trace, kernels.blend, kernels.copyIrradiance, kernels.copyDistance])
      // The blend has marked the probes a surface passed: asked again, their own quick blend would hide it.
      if (u.movedNow.value) {
        u.movedNow.value = 0
        u.movedKeep.value = 1
      }
      this.frames++
      this.warm += dt
      this.advanceSwitch()
      this.glass?.frame()
    } catch (error) {
      this.fail(error)
    }
  }

  /**
   * Compiles the scene's shaders in the background (three's compileAsync, which yields to the page), twice, through
   * copies of the meshes drawn with lit materials (each a mesh of its own sharing the geometry, where the mesh is):
   * - drawn with their own materials: v28's shaders. These copies keep them cached while the meshes use the probes'
   *   ones (three frees a shader no render data uses), so turning off finds them compiled;
   * - drawn with marked copies of the materials: three keys a shader by the material's settings (not the material
   *   itself), the lights and the environment, so these are cached under the keys the meshes get when the switch
   *   marks the materials, and making their render data again finds the shaders ready.
   * The copies, not the meshes, so the meshes' own render data is left alone (the switch makes it again a batch at a
   * time). Each set goes through a stand-in scene (a proxy) with the real scene's environment, fog and lights; the
   * light nodes are three's own per light, so the shadows are the real ones. The copies stay until turned off.
   */
  private async compileAhead(camera: Camera, current: () => boolean) {
    const renderer = this.renderer as unknown as CompilingRenderer
    this.proxies ??= { v28: new Scene(), probes: new Scene() }
    this.compileTarget ??= compileTarget()
    const view = framingCamera(camera, this.sources.content())
    this.releaseSceneCopies()
    const marked = new Map<Material, Material>()
    const markedCopy = (material: Material) => {
      if (!takesProbes(material)) return material
      let copy = marked.get(material)
      if (!copy) {
        copy = probeMarkedCopy(material, this.volume.uuid)
        marked.set(material, copy)
      }
      return copy
    }
    const v28 = new Group()
    const probes = new Group()
    for (const group of [v28, probes]) group.matrixWorldAutoUpdate = false
    this.scene.traverseVisible((object) => {
      const mesh = object as Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
      if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh || !materialsOf(mesh).some(takesProbes)) return
      for (const [group, material] of [
        [v28, mesh.material],
        [probes, Array.isArray(mesh.material) ? mesh.material.map(markedCopy) : markedCopy(mesh.material)],
      ] as const) {
        const copy = mesh.clone(false) as Mesh
        copy.material = material as Mesh['material']
        // Where the mesh is (its handedness is part of the pipeline's key), and compiled wherever the camera looks.
        copy.matrixAutoUpdate = false
        copy.matrix.copy(mesh.matrixWorld)
        copy.matrixWorld.copy(mesh.matrixWorld)
        copy.frustumCulled = false
        group.children.push(copy)
      }
    })
    this.copies = { meshes: [...v28.children, ...probes.children], materials: [...marked.values()] }
    const lights = sceneLights(this.renderer, this.scene)
    // The proxy adds the scene's lights, in the order three drew them, after the copies (which have none).
    await compileThrough(renderer, this.scene, this.compileTarget, v28, view, this.proxies.v28, lights, current)
    if (!current()) return
    const target = this.compileTarget
    const proxy = this.proxies.probes
    await this.makeLater((later) => {
      probes.children.push(...later)
      return compileThrough(renderer, this.scene, target, probes, view, proxy, lights, current)
    })
  }

  /** All the copies: freeing them lets three free what it made for them. */
  private releaseCopies() {
    letGoOf(this.shapeCopies)
    this.shapeCopies = { meshes: [], materials: [] }
    this.shapeKeys.clear()
    this.handLater = []
    this.releaseSceneCopies()
  }

  /** The compile ahead's own: what was made for the hand before it began stays. */
  private releaseSceneCopies() {
    if (this.copies) letGoOf(this.copies)
    this.copies = null
  }

  dispose() {
    if (this.disposed) return
    this.setEnabled(false)
    this.glass?.dispose()
    this.glass = null
    // Every mesh back as it was now: there are no more frames to do it a batch at a time.
    for (const mesh of this.refreshing) refreshMesh(mesh)
    this.refreshing = []
    this.phase = 'off'
    this.restoreClasses()
    // A rebuild still running sees this (and the BVH's own dispose stops its update) and writes nothing.
    this.disposed = true
    this.compileGeneration++
    // What a compile ahead still running draws with (the copies, the probes' maps, its target) goes once it has ended:
    // three's compile makes every render object first and builds their pipelines after, yielding between them, so
    // freeing them now would leave pipelines built for dead objects and could make the maps' textures again.
    this.afterCompile(() => {
      this.releaseCopies()
      onceNoneIsLost(() => {
        this.maps.dispose()
        this.compileTarget?.dispose()
        this.compileTarget = null
      })
    })
    this.disposeKernels()
    this.bvh?.dispose()
    this.bvh = null
    this.goLive(null, null, false)
    // Each buffer's dispose is what frees it on the GPU (three listens for the event).
    this.surfaces?.dispose()
    this.surfaces = null
    this.rays.dispose()
    this.lamps.dispose()
  }

  /** The traced meshes counted by kind, for the dev hook. */
  meshKinds(): Record<string, number> {
    return meshKinds(this.traced)
  }

  get rebuildPending(): boolean {
    return this.pending !== null || this.building || (this.signature === MOVED && !this.disposed)
  }

  /** v55: whether the picture that began at `picture` had a change of the house in it, or the hand is about to make one. */
  private readonly changing = (picture: number): boolean => {
    const at = this.sources.changedAt()
    return at >= picture || (this.sources.handMoving() && performance.now() - at < HAND_MS)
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

  /**
   * The sun: the shadow-casting directional light, as SunSky makes it (it is never removed in New; at night its
   * intensity is 0). A turn past SUN_RESET_DEGREES, or a change of colour or strength past SUN_RESET_CHANGE, is a sun
   * step; so is the light going (removed, hidden or turned off), which lights nothing from then on.
   */
  private followSun() {
    const sun = this.sun
    const radiance = this.uniforms.sunRadiance.value
    const present = !!sun && !!sun.parent && sun.visible && sun.intensity > 0
    if (present) {
      sun.getWorldPosition(_a)
      sun.target.getWorldPosition(_b)
      const toSun = _a.sub(_b).normalize()
      this.uniforms.toSun.value.copy(toSun)
      radiance.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity)
    } else {
      radiance.set(0, 0, 0)
    }
    const last = this.lastSunRadiance
    if (last.x < 0) {
      // The first frame: nothing to compare with.
      last.copy(radiance)
      this.lastToSun.copy(this.uniforms.toSun.value)
      return
    }
    const turn = present ? this.uniforms.toSun.value.angleTo(this.lastToSun) : 0
    const change = _a.subVectors(radiance, last).length() / Math.max(last.length(), radiance.length(), 1e-6)
    const lit = last.lengthSq() > 0 || radiance.lengthSq() > 0
    if (!lit || (turn <= SUN_RESET_DEGREES * RAD && change <= SUN_RESET_CHANGE)) return
    // Every change of the sun takes a sun blend with the probes' own rays (the quick one would shimmer through a drag):
    // the slow one for the small steps of a drag, a quicker one for a jump.
    const jump = turn > SUN_JUMP_DEGREES * RAD || change > SUN_JUMP_CHANGE
    this.lightStep(jump)
    // A jump catches up at once, as a drag does once it stops: on the jump blend alone the light of a room took up to
    // 3 s to settle in the browser (14:45 to 9:00 and back).
    if (jump) this.catchUp()
    last.copy(radiance)
    if (present) this.lastToSun.copy(this.uniforms.toSun.value)
  }

  /**
   * The lamps: LightPool's point lights, at most MAX_LAMPS, written for the trace each frame (only those lit). Each
   * light is followed by itself:
   * - one turning on or off, moving or changing (a fixture switched, added, removed, hidden or edited) opens a lamp
   *   window round where its light was and is (see LAMP_WINDOW_MS);
   * - one LightPool moved to another fixture only because the view moved (REASSIGNED_BY_VIEW: a walk through a house
   *   with more than its LIGHT_POOL fixtures swaps the pool's farthest lights every second or so) is a slow step: the
   *   trace sees it at once and the probes follow on the resting blend and rays. Each such swap opening a 1.6 s window
   *   of quick blend and 4x rays kept one open for as long as the walk, over a region grown by every swap (132 m wide
   *   after 10 s in the review's test). The swaps are the farthest of the eight, where the probes' lag shows least.
   */
  private followLamps() {
    const data = this.lamps.array as Float32Array
    const region = this.lampChange.makeEmpty()
    let count = 0
    let swapped = false
    for (const light of this.lampLights) {
      let now: Float32Array | null = null
      if (count < MAX_LAMPS && light.parent && light.visible && light.intensity > 0) {
        light.getWorldPosition(_a)
        const at = count * 8
        data[at] = _a.x
        data[at + 1] = _a.y
        data[at + 2] = _a.z
        data[at + 3] = light.distance
        data[at + 4] = light.color.r * light.intensity
        data[at + 5] = light.color.g * light.intensity
        data[at + 6] = light.color.b * light.intensity
        data[at + 7] = light.decay
        now = data.subarray(at, at + 8)
        count++
      }
      this.lampsSeen.add(light)
      const before = this.lampsBefore.get(light) ?? null
      if (sameLamp(now, before)) continue
      // Lit before and after, and the pool says the view moved it: no window. Turned off or on is always one, even
      // just after a swap (the flag stays until the pool's next ranking).
      if (now && before && light.userData[REASSIGNED_BY_VIEW] === true) swapped = true
      else {
        if (before) addLampRegion(region, before)
        if (now) addLampRegion(region, now)
      }
      if (!now) this.lampsBefore.delete(light)
      else if (before) before.set(now)
      else this.lampsBefore.set(light, now.slice())
    }
    // A lamp the scene no longer has (unmounted, or under a hidden parent) went.
    for (const [light, before] of this.lampsBefore) {
      if (this.lampsSeen.has(light)) continue
      addLampRegion(region, before)
      this.lampsBefore.delete(light)
    }
    this.lampsSeen.clear()
    const lit = count !== this.lampCount
    this.lampCount = count
    this.uniforms.lampCount.value = count
    const opened = !region.isEmpty()
    if (opened || swapped || lit) this.lamps.needsUpdate = true
    // Like an edit, round what changed: a lamp turned off in a room is the room going dark, whose last light drains
    // through its bounces only on the quick blend (on the jump blend, all five lamps of a room off had not settled
    // after 10 s in the browser; one lamp took 2.6-3 s).
    if (opened) this.reset(region, 'lamp')
    if (swapped) this.lampSwaps++
  }

  /**
   * The sky the rays see, turned as the materials see it (scene.environmentRotation, read every frame; a turn resets
   * the probes). Its strength is the map's own, not scene.environmentIntensity (see VolumeUniforms.skyIntensity), so
   * the dim in a room (0.6 to 0.3) changes only the reflections. v50: in Walk the rooms have a sky of their own, several
   * times stronger under a high sun, so the switch to it and back catches up at once, as a jump of the sun does.
   */
  private followEnvironment() {
    const { environment, environmentRotation } = this.scene
    const sky = skyOf(environment)
    if (sky) {
      this.uniforms.skyTint.value.set(sky.light.r, sky.light.g, sky.light.b)
      this.uniforms.roomSky.value.set(sky.rooms.r / sky.light.r, sky.rooms.g / sky.light.g, sky.rooms.b / sky.light.b)
      this.uniforms.rayRoomSky.value.copy(this.uniforms.roomSky.value)
      if (this.lastWalking !== null && this.lastWalking !== sky.walking) {
        this.lightStep()
        this.catchUp()
      }
      this.lastWalking = sky.walking
    }
    const rotation = `${environmentRotation.x},${environmentRotation.y},${environmentRotation.z},${environmentRotation.order}`
    if (rotation === this.lastRotation) return
    if (this.lastRotation !== '') this.lightStep()
    this.lastRotation = rotation
    // PMREMNode samples along the inverse turn (materialEnvRotation is the rotation's transpose); the same here.
    _rotation.makeRotationFromEuler(environmentRotation).transpose()
    this.uniforms.environmentRotation.value.setFromMatrix4(_rotation)
  }

  /**
   * Whether what the rays see changed. A single edit (the scene had been still, and no pointer or repeating key is
   * held) is rebuilt at once; otherwise a change is rebuilt only once the scene has stayed the same for SETTLE_MS, so a
   * drag (a new wall every frame or grid step) costs one rebuild when it stops, not one per step.
   */
  private checkScene(now: number) {
    this.sun = null
    const lamps: PointLight[] = []
    this.scene.traverseVisible((object) => {
      if (object instanceof DirectionalLight && object.castShadow) this.sun = object
      else if (object instanceof PointLight) lamps.push(object)
    })
    this.lampLights = lamps
    this.pruneTouched()
    if (this.building) return
    // The world matrices as the coming draw will have them: this runs before the frame's render, which is where three
    // brings them up to date, so a mesh a React commit has just added or moved still has its old (or no) placement.
    // Read stale, its signature changed again a frame later, and the later rebuild's houseBounds (which updates them)
    // changed it once more: two rebuilds per cutaway toggle in the view-state harness. Updating twice in a frame is
    // the same matrices, about 0.3 ms for the 40-room house.
    if (this.scene.matrixWorldAutoUpdate) this.scene.updateMatrixWorld()
    const { meshes, plants, panes, giSignature, signature } = this.traceable()
    // v55: a change made while the last rebuild ran is as old as it is, not as this first look at it after it: the stillness
    // that is waited for has begun with the change. So a rebuild that let pictures go by does not put the next one off too.
    // One made since is new, whatever came before it.
    const since = signature === this.lastBuild.signature ? this.lastBuild.changedAt : now
    this.lastBuild = NO_BUILD
    if (signature === this.signature) {
      this.pending = null
      this.refreshSurfaces()
      this.refreshGlass()
      return
    }
    if (this.pending?.signature !== signature) {
      // A single edit (the scene still before it, nothing held) is rebuilt once nothing more has changed for QUICK_MS:
      // one edit or view switch can reach the scene over a few React commits, and each would otherwise be a rebuild of
      // its own. Anything else waits for SETTLE_MS of stillness.
      const still = since - this.lastChangeAt >= SETTLE_MS
      this.lastChangeAt = since
      const quick = still && !this.sources.inputHeld() && this.signature !== ''
      this.pending = { signature, since, quick }
    }
    if (now - this.pending.since < (this.pending.quick ? QUICK_MS : SETTLE_MS)) return
    this.pending = null
    this.signature = signature
    void this.rebuild(meshes, panes, giSignature, plants)
  }

  /** What the rays are to trace, and its signature, as the scene's matrices now have it. */
  private traceable() {
    const plants: Mesh[] = []
    const meshes = giMeshes(this.scene, plants)
    // v35: with traced glass wanted, the glass panes are a second half of the signature, kept apart: a change of glass
    // only rebuilds without resetting the probes (see rebuild). v52: so are the plants, which only the glass rays meet.
    const panes = this.glassWanted ? glassPanes(this.scene) : null
    const giSignature = meshSignature(meshes)
    const signature = panes ? `${giSignature}|${glassSignature(panes)}|${meshSignature(plants)}` : giSignature
    return { meshes, plants, panes, giSignature, signature }
  }

  /**
   * v55: whether a rebuild now reading these meshes finds one that is not as it was when the rebuild began (`signature`),
   * or is hidden. Nothing else would tell once it is back: the scene is then the one the rebuild was begun for, and the
   * light would keep it where it was for good. So the signature is let go, and each mesh found elsewhere keeps the bounds of
   * both places without its key, which is what the next rebuild's light is made anew round (changedRegion).
   */
  private seeMoved(meshes: Mesh[], signature: string): boolean {
    if (meshSignature(meshes) === signature && meshes.every(isShown)) return false
    this.signature = MOVED
    for (const mesh of meshes) {
      const record = this.records.get(mesh)
      if (record && (record.key !== meshKey(mesh) || !isShown(mesh))) this.records.set(mesh, { key: '', box: worldBox(mesh, new Box3()).union(record.box) })
    }
    return true
  }

  /**
   * The region an edit changed: the bounds of every traced mesh that is new, gone or different since the last rebuild,
   * widened by FAST_REGION_MARGIN (the light of a room changes across the room, and its neighbours' a little). The
   * whole volume when nothing tells (the first build).
   */
  private changedRegion(meshes: Mesh[]): Box3 {
    const previous = this.records
    const next = new Map<Mesh, MeshRecord>()
    const region = new Box3()
    for (const mesh of meshes) {
      const key = meshKey(mesh)
      const before = previous.get(mesh)
      if (before && before.key === key) {
        next.set(mesh, before)
        continue
      }
      const box = worldBox(mesh, new Box3())
      next.set(mesh, { key, box })
      region.union(box)
      if (before) region.union(before.box)
    }
    for (const [mesh, record] of previous) if (!next.has(mesh)) region.union(record.box)
    const first = previous.size === 0
    this.records = next
    if (first || region.isEmpty()) return EVERYWHERE.clone()
    return region.expandByScalar(FAST_REGION_MARGIN)
  }

  /**
   * The BVH and the surfaces again for the current meshes, and the probes moved if the house's bounds did. The new
   * layout is applied only when the new BVH is swapped in: frames during the build go on tracing the old BVH, which
   * belongs to the old probe positions (and the fresh write a move needs is kept for the new data).
   * v35 (design A4): with `panes` (traced glass wanted) the glass proxy is merged and packed as an extra object, and the
   * glass records go live with the BVH. When the traced meshes are the same as at the last build (`giSignature`: a
   * change of glass only, or traced glass switched), the probes keep their light: no reset and no new layout.
   */
  private async rebuild(meshes: Mesh[], panes: Mesh[] | null = null, giSignature = meshSignature(meshes), plants: Mesh[] = []) {
    this.building = true
    const start = performance.now()
    let kept = false
    try {
      const traced = giSignature !== this.giSignature
      const root = this.sources.content()
      // The house's bounds (the content, without the scenery); the whole scene would include the sky box. v52: nor its
      // plants, which the probes do not see: a garden spread them thin, and moved them all at the next edit of a wall.
      const layout = traced ? probeLayout(root ? houseBounds(root, isPlantMesh) : new Box3(), MAX_PROBES, this.sources.lot()) : this.layout
      // v36: a repaint in the same commit as this rebuild, found as refreshSurfaces would have (before the records and
      // the BVH are replaced): a repainted mesh whose key is the same is in no changed region, and would get no reset.
      const repaintStart = performance.now()
      const repainted = meshes.length > 0 ? this.repaintedRegion() : null
      const repaintMs = repainted ? performance.now() - repaintStart : 0
      const region = traced ? this.changedRegion(meshes) : null
      this.giMeshCount = meshes.length
      this.traced = meshes
      if (meshes.length === 0) {
        // Nothing to trace (an empty scene): the probes keep what they had.
        this.disposeTrace()
        this.bvh?.dispose()
        this.bvh = null
        this.goLive(null, null, false)
        this.giSignature = giSignature
        if (!sameLayout(layout, this.layout)) this.applyLayout(layout)
        return
      }
      // The merge is a slice of its own (a few ms for a few hundred panes).
      const mergeStart = performance.now()
      const proxy = panes ? mergeGlass(panes) : null
      this.lastProxyMs = panes ? performance.now() - mergeStart : 0
      if (panes || repainted) await nextPicture()
      if (this.disposed) return
      if (!this.bvh) this.bvh = new GIBVH(meshes, { attributes: { position: 'vec4f' } })
      const bvh = this.bvh
      bvh.changing = this.changing
      bvh.extra = proxy ? [proxy.mesh] : []
      bvh.plants = panes ? plants : []
      bvh.objects = bvh.extra.length || bvh.plants.length ? [...meshes, ...bvh.plants, ...bvh.extra] : meshes
      bvh.shading = panes !== null
      bvh.allowed = new Set(meshes)
      const plantSignature = meshSignature(plants)
      let moved = false
      bvh.reading = () => {
        if (this.seeMoved(meshes, giSignature)) moved = true
        // The panes are merged already, where they stood as it began; the plants are read as the meshes are.
        if (panes) this.seeMoved(plants, plantSignature)
      }
      // v57 rule 56: between the slices of the update, once the card has drawn the house: read beside its first picture, one colour held the page up
      // for 47 to 67 ms, and for 9 after it. What is not read by the end, writeSurfaces reads.
      cardDone(this.renderer)
        .then(() => readMeansAhead(bvh.objects as Mesh[], nextPicture, () => !this.disposed && this.bvh === bvh))
        .catch((error: unknown) => console.warn('DDGI:', error))
      const done = await bvh.refresh()
      // Superseded: dispose (an unmount) bumped the update id, or the BVH was replaced. Nothing to write or report.
      if (!done || this.disposed || this.bvh !== bvh) return
      // In the same task as the update's last step, so a frame never traces the new BVH with the old surfaces, the old
      // probe positions or (v35) the old glass records and pane indices.
      const surfacesStart = performance.now()
      this.writeSurfaces(bvh)
      this.goLive(bvh, proxy, panes !== null)
      const relaid = !sameLayout(layout, this.layout)
      // Not when the whole house counts as changed (a first build, or one after a build that failed).
      kept = relaid && region !== null && !region.containsBox(EVERYWHERE) && this.carries(layout)
      if (relaid) this.applyLayout(layout, kept)
      if (traced) this.markRooms()
      this.lastBvhBlockMs = Math.max(this.lastProxyMs + repaintMs, bvh.longestSlice + (performance.now() - surfacesStart))
      this.bvhBuilds++
      this.lastBvhMs = performance.now() - start
      this.giSignature = moved ? MOVED : giSignature
      if (region && relaid && !kept) this.reset(EVERYWHERE)
      else if (region && repainted) this.reset(region.union(repainted))
      else if (region || repainted) this.reset((region ?? repainted) as Box3)
    } catch (error) {
      if (this.disposed) return
      this.fail(error)
      this.disposeTrace()
      this.bvh?.dispose()
      this.bvh = null
      this.goLive(null, null, false)
      // Built again from scratch next time, the whole volume taking the quick blend; from nothing if it had moved.
      if (kept) this.fresh = true
      this.records = new Map()
      this.giSignature = ''
    } finally {
      this.building = false
      const changedAt = this.sources.changedAt()
      this.lastBuild = changedAt > start && !this.disposed ? { signature: this.traceable().signature, changedAt } : NO_BUILD
    }
  }

  /**
   * v35: the glass as the BVH just built has it, live in the same task as its buffers: the hit and pane records, the
   * paneKey map and the glass views' uniforms. Without glass wanted (or without a BVH) none of it, and views() is null.
   */
  private goLive(bvh: GIBVH | null, proxy: GlassProxy | null, wanted: boolean) {
    if (!bvh || !wanted) {
      this.liveGlass = null
      this.livePanes = new Map()
      this.glassViews = null
      this.flatRecords = 0
      this.heldRecords = 0
      return
    }
    const before = this.liveGlass
    this.liveGlass = { proxy, hitCapacity: before?.hitCapacity ?? 0, paneCapacity: before?.paneCapacity ?? 0, records: before?.records ?? new Float32Array(0) }
    this.livePanes = proxy?.paneIndex ?? new Map()
    this.glassFrom = this.glassSource(bvh)
    this.writeGlassRecords(bvh, true)
    this.glassUniformsOf().proxyObject.value = bvh.proxyObject
  }

  /**
   * v35: every BVH object's hit record and every pane's pane record (records.ts) into glassData (layout.ts: hit records
   * from vec4 0, pane records from paneBase), each region with headroom; uploaded when `force`d or when they differ from
   * what is live (a repaint, a map's layer landing). Counts the flat and held records.
   */
  private writeGlassRecords(bvh: GIBVH, force: boolean) {
    const live = this.liveGlass
    if (!live) return
    const infos = bvh.getAllObjectInfo()
    const panes = live.proxy?.panes ?? []
    let { hitCapacity, paneCapacity } = live
    if (hitCapacity < infos.length) hitCapacity = Math.ceil(Math.max(infos.length, 2) * HEADROOM)
    if (paneCapacity < panes.length) paneCapacity = Math.ceil(Math.max(panes.length, 2) * HEADROOM)
    if (paneCapacity === 0) paneCapacity = 2
    const records = new Float32Array((hitCapacity * HIT_VEC4S + paneCapacity * PANE_VEC4S) * VEC4)
    const proxyMesh = live.proxy?.mesh ?? null
    let flat = 0
    let held = 0
    for (const info of infos) {
      const { object, instanceId: instance, group, objectIndex } = info
      const hit = { object, instance, group, shadingOffset: bvh.shadingOffsetOf(objectIndex), proxy: object === proxyMesh }
      const outcome = writeHitRecord(records, objectIndex * HIT_WORDS, hit, this.layers, this.layerMemory)
      if (outcome === 'flat') flat++
      else if (outcome === 'held') held++
    }
    const paneBase = paneBaseOf(hitCapacity)
    panes.forEach((pane, i) => writePaneRecord(records, paneBase * VEC4 + i * PANE_WORDS, pane))
    this.flatRecords = flat
    this.heldRecords = held
    const same = !force && records.length === live.records.length && records.every((value, i) => Object.is(value, live.records[i]))
    if (same) return
    live.records = records
    live.hitCapacity = hitCapacity
    live.paneCapacity = paneCapacity
    bvh.keep('glassData', new Uint32Array(records.buffer))
    this.glassUniformsOf().paneBase.value = paneBase
  }

  /**
   * v35: the glass records written again at a check that found the scene the same (repaints, layers landing). v36: only
   * when what they are written from changed (glassSource).
   */
  private refreshGlass() {
    const { bvh } = this
    if (!bvh?.ready || !this.liveGlass) return
    const from = this.glassSource(bvh)
    if (from === this.glassFrom) return
    this.glassFrom = from
    this.surfaceRefreshes++
    this.writeGlassRecords(bvh, false)
  }

  /** Every BVH object's surface into the kept buffer, grown (and the trace built again) when they no longer fit. */
  private writeSurfaces(bvh: GIBVH) {
    this.surfacesFrom = surfaceSignature(bvh.objects as Object3D[])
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

  /**
   * A repaint changes a colour without changing geometry: the surfaces are written again when they differ. v36: only
   * looked at when what they are written from changed (surfaceSignature), not at every check.
   */
  private refreshSurfaces() {
    const { bvh, surfaces } = this
    if (!bvh?.ready || !surfaces) return
    const from = surfaceSignature(bvh.objects as Object3D[])
    if (from === this.surfacesFrom) return
    this.surfacesFrom = from
    this.surfaceRefreshes++
    const { next, region } = this.surfaceDiff(bvh, surfaces.array as Float32Array)
    if (region.isEmpty()) return
    ;(surfaces.array as Float32Array).set(next)
    surfaces.needsUpdate = true
    // The rest tau is long, so a repaint takes the fast blend (round what was repainted) rather than seconds to show.
    this.reset(widened(region))
  }

  /**
   * v36: the region refreshSurfaces would reset for a repaint not yet written (null when there is none), for a rebuild
   * to reset with its own: the live BVH's surfaces against what its objects would write now. Walks the records only
   * when what they are written from changed (surfaceSignature).
   */
  private repaintedRegion(): Box3 | null {
    const { bvh, surfaces } = this
    if (!bvh?.ready || !surfaces || surfaceSignature(bvh.objects as Object3D[]) === this.surfacesFrom) return null
    const { region } = this.surfaceDiff(bvh, surfaces.array as Float32Array)
    return region.isEmpty() ? null : widened(region)
  }

  /**
   * What `bvh`'s objects would write as surfaces now (`next`), and the bounds of the meshes whose surfaces differ from
   * `array` (each from its record: the whole volume for one without). v52: a plant's is no matter to the probes.
   */
  private surfaceDiff(bvh: GIBVH, array: Float32Array): { next: Float32Array; region: Box3 } {
    const infos = bvh.getAllObjectInfo()
    const next = new Float32Array(Math.max(2, infos.length) * 4)
    for (const info of infos) writeSurface(next, info.objectIndex, info.object, info.instanceId, info.group)
    const region = new Box3()
    const plants = new Set(bvh.plants)
    for (const info of infos) {
      if (plants.has(info.object)) continue
      const at = info.objectIndex * 4
      if (array[at] === next[at] && array[at + 1] === next[at + 1] && array[at + 2] === next[at + 2] && array[at + 3] === next[at + 3]) continue
      const record = this.records.get(info.object as Mesh)
      region.union(record ? record.box : EVERYWHERE)
    }
    return { next, region }
  }

  /**
   * v36: what the glass records are written from: the BVH's objects as surfaceSignature has them with the layers, and
   * (pane records are read from the panes' materials, edited in place without a version) paneSignature of the panes.
   */
  private glassSource(bvh: GIBVH): string {
    const panes = this.liveGlass?.proxy?.panes ?? []
    return `${surfaceSignature(bvh.objects as Object3D[], this.layers)}|${paneSignature(panes.map((pane) => pane.material))}`
  }

  /** v54: which probes stand in a room, as the house's plan has it: asked again whenever its walls or roofs are traced anew. */
  private markRooms() {
    this.sources.rooms(this.layout, this.maps.rooms.array as Float32Array)
    this.maps.rooms.needsUpdate = true
  }

  /**
   * Whether the probes keep their light on a new grid: as many of them, and none further from where it stood than
   * CARRY_SHARE of the spacing. The house's top rising by a centimetre (a stair's rail, pulled) moves every probe by less,
   * and what each holds is as good there; starting anew lit the whole house again for it, noisily. Moves that follow each
   * other within a fast window count together, so many small ones carry no light further than one large one would.
   */
  private carries(next: ProbeLayout): boolean {
    const { spacing, counts } = this.layout
    const { first, last } = moveOf(this.layout, next)
    const { moved, movedLast } = this.uniforms
    const open = this.moveOpen()
    const way = (before: Vector3, axis: number, by: Vector3) => (open ? before.getComponent(axis) : 0) + by.getComponent(axis)
    return [0, 1, 2].every((axis) => next.counts[axis] === counts[axis] && Math.max(way(moved.value, axis, first), way(movedLast.value, axis, last)) <= CARRY_SHARE * spacing.getComponent(axis))
  }

  /** Whether the probes a surface passed are still settling: a window of an edit since the last move they kept their light in. */
  private moveOpen(): boolean {
    return this.clock - this.movedAt < this.fastWindowMs / 1000
  }

  /** No probe has moved under its light, or those a surface passed have settled. */
  private stillGrid() {
    const u = this.uniforms
    u.moved.value.set(0, 0, 0)
    u.movedLast.value.set(0, 0, 0)
    u.movedNow.value = 0
    u.movedKeep.value = 0
    this.movedAt = -Infinity
  }

  private applyLayout(layout: ProbeLayout, kept = false) {
    if (!kept || !this.moveOpen()) this.stillGrid()
    const u = this.uniforms
    if (kept) {
      const { first, last } = moveOf(this.layout, layout)
      u.moved.value.add(first)
      u.movedLast.value.add(last)
      u.movedNow.value = 1
      this.movedAt = this.clock
    }
    this.layout = layout
    const { origin, spacing, counts } = layout
    u.origin.value.copy(origin)
    u.spacing.value.copy(spacing)
    u.counts.value.set(counts[0], counts[1], counts[2])
    u.probeOrigin.value.copy(origin)
    u.probeSpacing.value.copy(spacing)
    u.probeCounts.value.set(counts[0], counts[1], counts[2])
    u.probeCount.value = this.probes
    u.maxDistance.value = spacing.length() * MAX_DISTANCE_CELLS
    if (kept) return
    this.fresh = true
    // The probes start again from one frame of data: the materials wait for a whole fast window of blending, as after
    // enabling, before they switch to them.
    if (!this.engaged) this.warm = 0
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
        blend: blendKernel(this.maps, this.rays, this.uniforms),
        copyIrradiance: copyKernel('irradiance', this.maps, this.uniforms),
        copyDistance: copyKernel('distance', this.maps, this.uniforms),
      }
    }
    const { node, sky } = traceKernel({ bvh, surfaces, maps: this.maps, environment, uniforms: this.uniforms, rays: this.rays, lamps: this.lamps })
    const kernels: Kernels = { key: this.traceKey(), trace: node, sky, ...this.blends, ready: false }
    this.kernels = kernels
    this.traceBuilds++
    // v57 rule 56: before three fills them with the zeros they begin with: the page itself never writes or reads these.
    makeOnCard(this.renderer, [this.rays, this.maps.irradiance, this.maps.distance])
    // Compiled in the background (the trace's shader took about 200 ms to compile in one frame); the probes wait for
    // it, keeping what they have.
    const renderer = this.renderer as unknown as { compileComputeAsync?(nodes: ComputeNode[]): Promise<void> }
    if (typeof renderer.compileComputeAsync !== 'function') {
      kernels.ready = true
      return
    }
    renderer
      .compileComputeAsync([kernels.trace, kernels.blend, kernels.copyIrradiance, kernels.copyDistance])
      .then(() => {
        kernels.ready = true
      })
      .catch((error: unknown) => {
        if (!this.disposed && this.kernels === kernels) this.fail(error)
      })
  }

  private disposeTrace() {
    this.kernels?.trace.dispose()
    this.kernels = null
  }

  private disposeKernels() {
    this.disposeTrace()
    if (this.blends) {
      this.blends.blend.dispose()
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
      get surfaceRefreshes() {
        return system.surfaceRefreshes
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
      get tauSun() {
        return system.tauSun
      },
      get sunWindowMs() {
        return system.sunWindowMs
      },
      get tauJump() {
        return system.tauJump
      },
      get holdShare() {
        return system.holdShare
      },
      get lamps() {
        return system.lampCount
      },
      get lampSwaps() {
        return system.lampSwaps
      },
      get compiled() {
        return system.compiled
      },
      get lastCompileMs() {
        return system.lastCompileMs
      },
      get bvhGrowths() {
        return system.bvh?.growths ?? 0
      },
      get glassWanted() {
        return system.glassWanted
      },
      setGlassWanted: (on) => system.setGlassWanted(on),
      get glassPanes() {
        return system.liveGlass?.proxy?.panes.length ?? 0
      },
      get proxyTriangles() {
        return (system.liveGlass?.proxy?.mesh.geometry.index?.count ?? 0) / 3
      },
      get flatRecords() {
        return system.flatRecords
      },
      get heldRecords() {
        return system.heldRecords
      },
      get lastProxyMs() {
        return system.lastProxyMs
      },
      glassViews: () => system.views(),
    }
  }
}

/**
 * A camera like the page's (the same kind: a shader can depend on it) that sees the whole house, for the compile
 * ahead: three compiles only what a camera sees, and what is out of view would compile as it came into view.
 */
function framingCamera(camera: Camera, content: Object3D | null): Camera {
  const view = camera.clone()
  const perspective = view as PerspectiveCamera
  if (!perspective.isPerspectiveCamera || !content) return view
  _box.copy(houseBounds(content))
  if (_box.isEmpty()) return view
  _box.getBoundingSphere(_sphere)
  const radius = Math.max(_sphere.radius, 1)
  perspective.fov = 60
  perspective.aspect = 1
  perspective.near = 0.05
  perspective.far = radius * 4 + 2000
  perspective.position.copy(_sphere.center).add(_a.set(1, 0.8, 1).normalize().multiplyScalar(radius / Math.sin(30 * RAD)))
  perspective.lookAt(_sphere.center)
  perspective.updateProjectionMatrix()
  perspective.updateMatrixWorld(true)
  return perspective
}
