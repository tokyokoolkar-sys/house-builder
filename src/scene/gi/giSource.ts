// v29 DDGI (SPEC v29 rule 4): what the probes' rays see. Every visible opaque mesh that casts or takes a shadow, the
// site ground included: floors and ceilings that cast none still stop light and colour the bounce. Glass, ghosts,
// overlays, tool lines and the sky are left out.
import { MeshPhysicalMaterial, type BufferGeometry, type Color, type Material, type Mesh, type Object3D, type Texture, type Vector2 } from 'three'
import { glassInfo } from '../../features/glass/glassMaterial'
import type { TextureLayers } from './glass/contract'

const trianglesOf = (geometry: BufferGeometry) =>
  Math.floor((geometry.index ? geometry.index.count : (geometry.attributes.position?.count ?? 0)) / 3)

/** A material the rays should stop at: it draws, it is not see-through glass, and it is not faded. */
function solid(material: Material): boolean {
  if (!material.visible) return false
  if (material.transparent && material.opacity < 1) return false
  // A blended material that draws its shape from a picture's alpha (a soft shadow, a decal) is mostly holes.
  const textured = material as Material & { map?: unknown; alphaMap?: unknown }
  if (material.transparent && (textured.map || textured.alphaMap)) return false
  if (material instanceof MeshPhysicalMaterial && material.transmission > 0) return false
  return true
}

/**
 * v34: a mesh whose userData carries this key, set true, is left out of the rays, though it is opaque: a glass unit's
 * spacer, which stands between panes the rays already pass through (SPEC v34 rule 11).
 */
export const UNTRACED = 'untraced'

/** Fat lines (three's Line2 family) are meshes of screen-facing quads: tool lines and outlines, never walls. */
function isLineMesh(mesh: Mesh): boolean {
  const flags = mesh as Mesh & { isLine2?: boolean; isLineSegments2?: boolean; isWireframe?: boolean }
  const geometry = mesh.geometry as BufferGeometry & { isInstancedBufferGeometry?: boolean }
  return !!(flags.isLine2 || flags.isLineSegments2 || flags.isWireframe || geometry.isInstancedBufferGeometry)
}

/** A mesh's materials, one or several (geometry groups); none for a mesh without one. */
const materialsOf = (mesh: Mesh): Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter(Boolean)

/** Whether a mesh with these materials is solid: any one solid material is enough, as the BVH takes the whole mesh. */
export const solidMaterials = (mesh: Mesh): boolean => materialsOf(mesh).some(solid)

/**
 * The meshes under `root` the rays trace: visible all the way up, with triangles, solid (see `solid`), and casting or
 * taking shadows (overlays, labels and ghosts do neither). The sky and fat lines are never ones. A mesh inside a mesh
 * already taken is skipped, because the BVH packs a mesh's children with it.
 */
export function giMeshes(root: Object3D): Mesh[] {
  const found: Mesh[] = []
  const visit = (object: Object3D, insideMesh: boolean) => {
    if (!object.visible) return
    const mesh = object as Mesh & { isSkyMesh?: boolean; isSky?: boolean }
    const take =
      !insideMesh &&
      mesh.isMesh === true &&
      !mesh.isSkyMesh &&
      !mesh.isSky &&
      !!mesh.geometry?.attributes.position &&
      trianglesOf(mesh.geometry) > 0 &&
      (mesh.castShadow || mesh.receiveShadow) &&
      mesh.userData[UNTRACED] !== true &&
      !isLineMesh(mesh) &&
      solidMaterials(mesh)
    if (take) found.push(mesh)
    for (const child of object.children) visit(child, insideMesh || take)
  }
  visit(root, false)
  return found
}

/**
 * v35 traced glass (SPEC v35 rules 2, 5): the glass panes under `root` the glass rays see, traced or pass-through alike
 * (paneKind sorts them): visible all the way up, with triangles, drawn with one New glass material (glassInfo), and not
 * a spacer (UNTRACED). Fat lines are never ones; a pane inside a pane already taken is skipped, as giMeshes does. An
 * instanced mesh (a railing's panels of one size) is one entry: each of its instances is a pane of the proxy.
 * giMeshes never takes glass (solid() rejects it), so the two lists never share a mesh.
 */
export function glassPanes(root: Object3D): Mesh[] {
  const found: Mesh[] = []
  const visit = (object: Object3D, insideMesh: boolean) => {
    if (!object.visible) return
    const mesh = object as Mesh
    const take =
      !insideMesh &&
      mesh.isMesh === true &&
      !Array.isArray(mesh.material) &&
      !!mesh.material &&
      glassInfo(mesh.material) !== undefined &&
      !!mesh.geometry?.attributes.position &&
      trianglesOf(mesh.geometry) > 0 &&
      mesh.userData[UNTRACED] !== true &&
      !isLineMesh(mesh)
    if (take) found.push(mesh)
    for (const child of object.children) visit(child, insideMesh || take)
  }
  visit(root, false)
  return found
}

/**
 * A traced mesh's kind, for the dev hook's census: where it sits (the nearest named ancestor, itself included, or
 * "scenery" for the site, else "house"), its geometry's type, and which shadows it has. The house's own meshes carry
 * few names, so the geometry type and the shadow flags are what tell walls (extruded, casting and taking) from floors
 * and ceilings (often taking only) and furniture.
 */
export function giTag(mesh: Mesh): string {
  let place = ''
  for (let object: Object3D | null = mesh; object && !place; object = object.parent) {
    if (object.name) place = object.name
    else if (object.userData.scenery === true) place = 'scenery'
  }
  const shadows = mesh.castShadow ? (mesh.receiveShadow ? 'casts+takes' : 'casts') : 'takes'
  const instanced = (mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh ? ' instanced' : ''
  return `${place || 'house'} ${mesh.geometry.type}${instanced} ${shadows}`
}

/** How many traced meshes there are of each kind (see giTag). */
export function meshKinds(meshes: Mesh[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const mesh of meshes) {
    const tag = giTag(mesh)
    counts[tag] = (counts[tag] ?? 0) + 1
  }
  return counts
}

/** FNV-1a over 32-bit words, kept as an unsigned integer. */
function mix(hash: number, word: number): number {
  return Math.imul(hash ^ (word >>> 0), 16777619) >>> 0
}

const floatWords = new Float32Array(1)
const floatBits = new Uint32Array(floatWords.buffer)

/** An attribute's version; an interleaved one keeps it on its buffer. */
function versionOf(attribute: BufferGeometry['index'] | BufferGeometry['attributes'][string] | undefined): number {
  if (!attribute) return 0
  return 'isInterleavedBufferAttribute' in attribute && attribute.isInterleavedBufferAttribute ? attribute.data.version : (attribute as { version: number }).version
}

function mixString(hash: number, text: string): number {
  for (let i = 0; i < text.length; i++) hash = mix(hash, text.charCodeAt(i))
  return hash
}

function mixFloat(hash: number, value: number): number {
  floatWords[0] = value
  return mix(hash, floatBits[0])
}

type Instanced = Mesh & { isInstancedMesh?: boolean; instanceMatrix?: { version: number }; instanceColor?: { version: number } | null }

/** v36: an instanced mesh's per-instance data versions (matrices, colours: none is not version 0), 0 for any other mesh. */
function mixInstances(hash: number, mesh: Mesh): number {
  const instanced = mesh as Instanced
  if (!instanced.isInstancedMesh) return mix(hash, 0)
  hash = mix(hash, (instanced.instanceMatrix?.version ?? 0) + 1)
  return mix(hash, instanced.instanceColor ? instanced.instanceColor.version + 1 : 0)
}

/**
 * A cheap fingerprint of what the rays see: each mesh and its geometry (uuid), the versions of its geometry's position
 * and index data, its world matrix and (v36, SPEC v36 rule 9 b) an instanced mesh's instance matrix and colour versions,
 * so an edit that keeps the count (a facade's copies moved or shaded in place) is seen. Any change means the BVH no
 * longer matches the scene. Building a BVH does not
 * change it: three-mesh-bvh reorders an index in place without bumping its version, and gives an unindexed geometry a
 * new index at version 0, which reads as no index did (see the test).
 */
export function meshSignature(meshes: Mesh[]): string {
  let hash = 2166136261
  for (const mesh of meshes) {
    hash = mixString(hash, mesh.uuid)
    hash = mixString(hash, mesh.geometry.uuid)
    hash = mix(hash, versionOf(mesh.geometry.attributes.position))
    hash = mix(hash, versionOf(mesh.geometry.index))
    hash = mix(hash, (mesh as Mesh & { count?: number }).count ?? 1)
    hash = mixInstances(hash, mesh)
    for (const element of mesh.matrixWorld.elements) hash = mixFloat(hash, element)
  }
  return `${meshes.length}:${hash.toString(16)}`
}

type Surface = Material & {
  color?: Color
  map?: Texture | null
  normalMap?: Texture | null
  normalScale?: Vector2
  roughness?: number
  metalness?: number
  emissive?: Color
  emissiveIntensity?: number
  vertexColors?: boolean
}

const mixColour = (hash: number, colour: Color | undefined): number =>
  colour ? mixFloat(mixFloat(mixFloat(hash, colour.r), colour.g), colour.b) : mix(hash, 0)

/** A map as a surface reads it: which texture, its version (a picture landing moves it), its uv transform, its layer. */
function mixTexture(hash: number, texture: Texture | null | undefined, slot: 'albedo' | 'normal', layers: SurfaceLayers | undefined): number {
  if (!texture) return mix(hash, 0)
  hash = mix(mix(hash, texture.id), texture.version)
  for (const value of [texture.repeat.x, texture.repeat.y, texture.offset.x, texture.offset.y, texture.center.x, texture.center.y]) hash = mixFloat(hash, value)
  if (layers) hash = mix(mix(hash, layers.layerOf(texture, slot) + 1), layers.readable(texture) ? 1 : 0)
  return hash
}

/** Everything of a material a surface or a hit record is written from (colours are edited in place, unversioned). */
function mixMaterial(hash: number, material: Material, layers: SurfaceLayers | undefined): number {
  const surface = material as Surface
  hash = mix(mix(mix(hash, material.version), material.side), surface.vertexColors ? 1 : 0)
  hash = mixColour(hash, surface.color)
  hash = mixTexture(hash, surface.map, 'albedo', layers)
  hash = mixTexture(hash, surface.normalMap, 'normal', layers)
  hash = mixFloat(mixFloat(hash, surface.normalScale?.x ?? 1), surface.normalScale?.y ?? 1)
  hash = mixFloat(mixFloat(hash, surface.roughness ?? 1), surface.metalness ?? 0)
  hash = mixColour(hash, surface.emissive)
  return mixFloat(hash, surface.emissiveIntensity ?? 1)
}

/** what surfaceSignature asks of the glass rays' texture layers */
export type SurfaceLayers = Pick<TextureLayers, 'layerOf' | 'readable'>

/**
 * v36 (SPEC v36 rule 9 c): a cheap fingerprint of what the probes' surfaces and (with `layers`) the glass rays' hit
 * records are written from, besides the geometry and placement meshSignature covers: each object's materials (their
 * colours, maps with their versions and uv transforms, sides, vertex colours, roughness, metalness, emissive), its
 * instance colours' version and its geometry's vertex colours' version; with `layers`, the layer and readability of
 * each map. The same fingerprint means the same surfaces and records, so a scene check that finds the scene unchanged
 * writes nothing. It walks the objects and their materials, never the instances: a facade of 20 000 copies is one mesh.
 */
export function surfaceSignature(objects: readonly Object3D[], layers?: SurfaceLayers): string {
  let hash = 2166136261
  const seen = new Set<Material>()
  for (const object of objects) {
    const mesh = object as Mesh
    hash = mix(hash, mesh.id)
    if (!mesh.isMesh) continue
    hash = mixInstances(hash, mesh)
    const colours = mesh.geometry?.attributes.color
    hash = mix(hash, colours ? versionOf(colours) + 1 : 0)
    for (const material of materialsOf(mesh)) {
      hash = mix(hash, material.id)
      if (seen.has(material)) continue
      seen.add(material)
      hash = mixMaterial(hash, material, layers)
    }
  }
  return `${objects.length}:${hash.toString(16)}`
}
