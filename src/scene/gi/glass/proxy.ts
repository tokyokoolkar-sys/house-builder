// v35 traced glass (SPEC v35 rules 2, 4, 5; design A2): the glass proxy. Every glass pane the glass rays see (giSource's
// glassPanes, traced and pass-through alike) merged into one world-space mesh, which DDGI's BVH holds as one extra
// object: the probes' records hide it and the glass rays' records show it (ddgiSystem's GIBVH). Each pane, and each
// instance of an instanced pane mesh (a railing's panels), is a pane of its own: its triangles carry its pane index
// (the PANE_INDEX vertex attribute, which the shading buffer's last word holds for the proxy), and its pane record
// (records.ts) its unit, tint and centre.
import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Uint32BufferAttribute,
  Vector3,
  type InstancedMesh,
  type Material,
} from 'three'
import { paneKind } from '../../../features/glass/glassMaterial'
import { meshSignature } from '../giSource'
import { PANE_PASS, unitDataOf, type GlassUnitData, type PaneKind } from './unitData'

/** the proxy geometry's per-vertex pane index (Uint32, one item) */
export const PANE_INDEX = 'paneIndex'

/** One pane of the proxy: a pane mesh, or one instance of an instanced one. */
export interface ProxyPane {
  mesh: Mesh
  /** the instance (0 for a mesh that is not instanced) */
  instance: number
  material: Material
  kind: PaneKind
  /** the mesh's unit data; undefined for a pane drawn without (pass-through) */
  unit: GlassUnitData | undefined
  /** from 1, one per unit (an opening's panes share theirs) and one per instance of an instanced mesh */
  unitId: number
  /** the centre of the pane's geometry bounds, in world space (never the mesh's origin: see unitData's z) */
  centre: Vector3
  /** half the pane's depth along its local +Z (m): a one-pane unit's drawn thickness, else its geometry's */
  half: number
}

export interface GlassProxy {
  /** the merged panes in world space (identity matrix), never drawn and in no scene */
  mesh: Mesh
  /** by pane index */
  panes: ProxyPane[]
  /** paneKey to the first pane index of the mesh carrying it (an instanced mesh's panes follow in instance order) */
  paneIndex: Map<string, number>
  signature: string
  /** pane meshes whose paneKey another mesh already had: they find that mesh's panes */
  duplicates: number
}

type Instanced = Mesh & { isInstancedMesh?: boolean; count?: number; instanceMatrix?: { version: number } }

const instancesOf = (mesh: Mesh): number => ((mesh as Instanced).isInstancedMesh ? ((mesh as Instanced).count ?? 0) : 1)

/** never drawn: the BVH reads only the proxy's geometry */
let proxyMaterial: MeshBasicMaterial | null = null

/**
 * The proxy's fingerprint: meshSignature over the panes (geometry, data versions, placement), and each pane's material,
 * kind, paneKey and instance placements, so a glass-only edit (a tint, a unit) merges the panes again.
 */
export function glassSignature(panes: Mesh[]): string {
  let text = meshSignature(panes)
  for (const mesh of panes) {
    const material = mesh.material as Material
    const instanced = mesh as Instanced
    text += `|${material.uuid}:${paneKind(mesh, material)}:${unitDataOf(mesh)?.paneKey ?? '-'}:${instanced.instanceMatrix?.version ?? ''}`
  }
  return text
}

const _matrix = new Matrix4()
const _instance = new Matrix4()
const _normalMatrix = new Matrix3()
const _vector = new Vector3()

/**
 * The panes merged into one world-space mesh (design A2): positions with each pane's world matrix (and its instance's)
 * applied, normals turned alike, uvs copied, a pane index per vertex, the winding flipped for a mirrored pane so its
 * front stays its front. null when there is nothing to merge: glass wanted in a scene without glass adds no object.
 */
export function mergeGlass(meshes: Mesh[]): GlassProxy | null {
  let vertices = 0
  let indices = 0
  for (const mesh of meshes) {
    const count = instancesOf(mesh)
    const geometry = mesh.geometry
    vertices += geometry.attributes.position.count * count
    indices += (geometry.index ? geometry.index.count : geometry.attributes.position.count) * count
  }
  if (vertices === 0 || indices === 0) return null
  const positions = new Float32Array(vertices * 3)
  const normals = new Float32Array(vertices * 3)
  const uvs = new Float32Array(vertices * 2)
  const paneOf = new Uint32Array(vertices)
  const index = new Uint32Array(indices)
  const panes: ProxyPane[] = []
  const paneIndex = new Map<string, number>()
  const unitIds = new Map<string, number>()
  let duplicates = 0
  let vertex = 0
  let at = 0
  for (const mesh of meshes) {
    const geometry = mesh.geometry
    const material = mesh.material as Material
    const unit = unitDataOf(mesh)
    const kind = paneKind(mesh, material) || PANE_PASS
    const count = instancesOf(mesh)
    const position = geometry.attributes.position
    const normal = geometry.attributes.normal
    const uv = geometry.attributes.uv
    const source = geometry.index
    const triangleIndices = source ? source.count : position.count
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bounds = geometry.boundingBox!
    if (unit && count > 0) {
      if (paneIndex.has(unit.paneKey)) duplicates++
      else paneIndex.set(unit.paneKey, panes.length)
    }
    for (let instance = 0; instance < count; instance++) {
      _matrix.copy(mesh.matrixWorld)
      if ((mesh as Instanced).isInstancedMesh) {
        ;(mesh as InstancedMesh).getMatrixAt(instance, _instance)
        _matrix.multiply(_instance)
      }
      _normalMatrix.getNormalMatrix(_matrix)
      const flip = _matrix.determinant() < 0
      const pane = panes.length
      const base = vertex
      for (let i = 0; i < position.count; i++, vertex++) {
        _vector.fromBufferAttribute(position, i).applyMatrix4(_matrix).toArray(positions, vertex * 3)
        if (normal) _vector.fromBufferAttribute(normal, i).applyMatrix3(_normalMatrix).normalize().toArray(normals, vertex * 3)
        if (uv) {
          uvs[vertex * 2] = uv.getX(i)
          uvs[vertex * 2 + 1] = uv.getY(i)
        }
        paneOf[vertex] = pane
      }
      for (let i = 0; i < triangleIndices; i += 3, at += 3) {
        const a = source ? source.getX(i) : i
        const b = source ? source.getX(i + 1) : i + 1
        const c = source ? source.getX(i + 2) : i + 2
        index[at] = base + a
        index[at + 1] = base + (flip ? c : b)
        index[at + 2] = base + (flip ? b : c)
      }
      // A one-pane unit is its drawn thickness (railings, voids, dormers, Thin); a pane of several, its geometry's depth.
      const onePane = unit !== undefined && unit.depth === unit.glass
      const depthScale = _vector.setFromMatrixColumn(_matrix, 2).length()
      const half = onePane ? unit.glass / 2 : ((bounds.max.z - bounds.min.z) / 2) * depthScale
      const unitKey = unit ? ((mesh as Instanced).isInstancedMesh ? `${unit.key}@${instance}` : unit.key) : `${mesh.uuid}@${instance}`
      let unitId = unitIds.get(unitKey)
      if (unitId === undefined) unitIds.set(unitKey, (unitId = unitIds.size + 1))
      const centre = bounds.getCenter(new Vector3()).applyMatrix4(_matrix)
      panes.push({ mesh, instance, material, kind, unit, unitId, centre, half })
    }
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new Float32BufferAttribute(positions, 3))
  merged.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  merged.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  merged.setAttribute(PANE_INDEX, new Uint32BufferAttribute(paneOf, 1))
  merged.setIndex(new Uint32BufferAttribute(index, 1))
  proxyMaterial ??= new MeshBasicMaterial()
  const mesh = new Mesh(merged, proxyMaterial)
  mesh.name = 'glass proxy'
  mesh.castShadow = false
  mesh.matrixAutoUpdate = false
  mesh.matrixWorldAutoUpdate = false
  return { mesh, panes, paneIndex, signature: glassSignature(meshes), duplicates }
}
