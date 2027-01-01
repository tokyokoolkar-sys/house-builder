// v40 (SPEC v40 rule 7): the shaders a textured surface needs, compiled before it is drawn, so neither a pick nor a
// change that brings textures in (undo, paste, a loaded house) makes a long frame.
// - The gate: a material about to leave its kind for its texture waits, drawing its kind (the same shader as the finish
//   untextured), while the shapes that wear it are compiled, then takes the texture, one material a frame.
// - The warm-up: when the panel opens, the selected part's shapes are compiled as a pick would make them, so the pick's
//   gate finds them done.
// With Bounced light On (WebGPU) through Bounced light's own compile ahead (the probes' shaders: one 128 ms frame per
// shape otherwise, 0.9-1.7 s after the pick); on WebGL through three's compileAsync into a render target, as the
// effects draw (one 106 ms frame otherwise). On WebGPU without Bounced light nothing waits (picks measured 19-36 ms).
import { Group, WebGLRenderTarget, type Camera, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type WebGLRenderer } from 'three'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { meshesOf } from '../../scene/highlight/pickMeshes'
import { rendererChoice } from '../../scene/renderer'
import { catalogShapeCopy, setCatalogGate } from '../finishes/materials'
import { hexBeforeCompile, variedBeforeCompile } from '../textures/hexGL'
import { HEX_MARK } from './nodeSlots'

/** Bounced light's compile ahead (DDGISystem.compileShapes), while it is on. */
export interface ShapeCompiler {
  compileShapes(root: Group): Promise<unknown>
}

interface Host {
  gl: unknown
  scene: Object3D
  camera: () => Camera
}

let host: Host | null = null
let compiler: ShapeCompiler | null = null
/** WebGL: the shapes compiled this page, and their copies (kept: disposing them would let three free the programs) */
const webglShapes = new Set<string>()
const webglKept: Material[] = []
let webglTarget: WebGLRenderTarget | null = null

const webgpu = () => rendererChoice() === 'webgpu'

/** The scene, its renderer and its camera (CatalogHost.tsx). */
export function setCatalogHost(given: Host | null): void {
  host = given
  if (!given) releaseAll()
}

/** Bounced light's system, when it starts and stops (DDGI.tsx). Stopping lets every waiting material go. */
export function setShapeCompiler(given: ShapeCompiler | null): void {
  compiler = given
  if (!given && webgpu()) releaseAll()
}

/** v47: a drawn texture compiles a shader of its own, hex-tiled or plain (WebGL: its hook; WebGPU: the hex mark) */
const tilingKey = (material: MeshStandardMaterial) =>
  (material.onBeforeCompile === hexBeforeCompile ? 'h' : material.onBeforeCompile === variedBeforeCompile ? 'v' : '') +
  String((material as unknown as Record<string, unknown>)[HEX_MARK] ?? '')

/** What three keys a pipeline by besides the material: the geometry's attributes and the object's (roughly). */
function shapeKey(mesh: Mesh, materials: readonly MeshStandardMaterial[]): string {
  const geometry = mesh.geometry
  const attributes = Object.keys(geometry.attributes).sort().join(',')
  const object = [
    geometry.index ? 'x' : '',
    (mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh ? 'i' : '',
    mesh.receiveShadow ? 'r' : '',
    mesh.castShadow ? 'c' : '',
    Object.keys(geometry.morphAttributes).length ? 'm' : '',
    mesh.matrixWorld.determinant() < 0 ? 'f' : '',
  ].join('')
  const looks = materials
    .map((m) => [m.side, m.transparent, m.depthWrite, m.emissiveIntensity > 0, m.vertexColors, (m as { contextNode?: unknown }).contextNode ? 'n' : '', tilingKey(m)].join(','))
    .join(';')
  return `${attributes}|${object}|${looks}`
}

/**
 * Copies of `meshes`, one per shape, each wearing the textured copy of one of its materials that `wanted` accepts (one
 * at a time: a change gives one part a texture), placed where the mesh is (its handedness is part of the key).
 */
function shapesOf(meshes: Iterable<Mesh>, wanted: (material: Material) => boolean, skip: ReadonlySet<string>): Mesh[] {
  const found: Mesh[] = []
  const keys = new Set<string>()
  for (const mesh of meshes) {
    const odd = mesh as Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
    if (odd.isSkinnedMesh || odd.isBatchedMesh) continue
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    materials.forEach((material, i) => {
      if (!wanted(material)) return
      const shaped = catalogShapeCopy(material)
      if (!shaped) return
      const worn = materials.map((m, j) => (j === i ? shaped : m) as MeshStandardMaterial)
      const key = shapeKey(mesh, worn)
      if (keys.has(key) || skip.has(key)) return
      keys.add(key)
      const copy = mesh.clone(false) as Mesh
      copy.material = Array.isArray(mesh.material) ? worn : worn[0]
      copy.matrixAutoUpdate = false
      copy.matrix.copy(mesh.matrixWorld)
      copy.matrixWorld.copy(mesh.matrixWorld)
      copy.frustumCulled = false
      copy.userData = { shapeKey: key }
      found.push(copy)
    })
  }
  return found
}

/** Compiles the shapes: Bounced light's compile ahead on WebGPU (nothing when it is off), three's on WebGL. */
async function compile(meshes: Mesh[]): Promise<void> {
  if (!host || meshes.length === 0) return
  if (webgpu()) {
    if (!compiler) return
    const root = new Group()
    root.children.push(...meshes)
    await compiler.compileShapes(root)
    return
  }
  const gl = host.gl as WebGLRenderer
  const root = new Group()
  for (const mesh of meshes) {
    webglShapes.add(String(mesh.userData.shapeKey))
    webglKept.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
    root.children.push(mesh)
  }
  // The effects draw the house into a render target: three's programs are made for a target (linear output, no tone
  // mapping), so the compile is made into one too; the program's settings are taken when compileAsync starts.
  webglTarget ??= new WebGLRenderTarget(1, 1)
  const previous = gl.getRenderTarget()
  gl.setRenderTarget(webglTarget)
  const done = gl.compileAsync(root, host.camera(), host.scene as never)
  gl.setRenderTarget(previous)
  await done
}

/** The meshes in the scene wearing any of `materials`. */
function meshesWearing(scene: Object3D, materials: ReadonlySet<Material>): Mesh[] {
  const found: Mesh[] = []
  scene.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const worn = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (worn.some((material) => materials.has(material))) found.push(mesh)
  })
  return found
}

// --- the gate ---

/** materials compiled for (or let go without waiting): they never wait again */
const passed = new WeakSet<Material>()
/** every material waiting, queued or being compiled for, and its release */
const held = new Map<Material, () => void>()
/** those not yet in a run */
const queued = new Set<Material>()
let runQueued = false
/** released, one a frame */
const releases: Array<() => void> = []
let releasing = false
let releaseFailed = false

/** One release a frame; one that throws is reported once a page and the rest still go. */
function releaseOneAFrame(): void {
  if (releasing) return
  releasing = true
  requestAnimationFrame(function step() {
    try {
      releases.shift()?.()
    } catch (error) {
      if (!releaseFailed) {
        releaseFailed = true
        console.error('Poly Haven textures: a material failed to take its texture', error)
      }
    }
    if (releases.length) requestAnimationFrame(step)
    else releasing = false
  })
}

function release(materials: Iterable<Material>): void {
  for (const material of materials) {
    const go = held.get(material)
    held.delete(material)
    queued.delete(material)
    passed.add(material)
    if (go) releases.push(go)
  }
  if (releases.length) releaseOneAFrame()
}

function releaseAll(): void {
  release([...held.keys()])
}

/** A frame after the first wait (the meshes are in the scene by then): compiles what waits, then lets it go. */
async function runGate(): Promise<void> {
  runQueued = false
  const batch = new Set(queued)
  queued.clear()
  if (batch.size === 0) return
  try {
    if (host) await compile(shapesOf(meshesWearing(host.scene, batch), (m) => batch.has(m), webgpu() ? new Set() : webglShapes))
  } catch (error) {
    console.warn('compiling textured surfaces ahead failed', error)
  } finally {
    release([...batch].filter((material) => held.has(material)))
  }
}

function gate(material: MeshStandardMaterial, go: () => void): boolean {
  if (passed.has(material) || !host) return true
  if (webgpu() && !compiler) return true
  // Asked again while it waits (its maps arrived, a repaint): it goes on waiting, released as before.
  const waiting = held.has(material)
  held.set(material, go)
  if (waiting) return false
  queued.add(material)
  if (!runQueued) {
    runQueued = true
    requestAnimationFrame(() => void runGate())
  }
  return false
}

setCatalogGate(gate)

// --- the warm-up ---

/** Compiles ahead what a pick for the selected part would draw (the panel calls it when it opens). */
export async function warmSelected(): Promise<void> {
  if (!host || (webgpu() && !compiler)) return
  const selected = useUI.getState().selected
  if (!selected.length) return
  const meshes = meshesOf(host.scene, useHouse.getState().doc, selected)
  await compile(shapesOf(meshes, () => true, webgpu() ? new Set() : webglShapes))
}
