// v29 DDGI (SPEC v29 rule 4): what the probes' rays see. Every visible mesh that casts a shadow, plus the site ground
// (meshes in a `userData.scenery` subtree that take shadows). Glass, ghosts, overlays and the sky are left out.
import { MeshPhysicalMaterial, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three'

const trianglesOf = (geometry: BufferGeometry) =>
  Math.floor((geometry.index ? geometry.index.count : (geometry.attributes.position?.count ?? 0)) / 3)

/** A material the rays should stop at: it draws, it is not see-through glass, and it is not faded. */
function solid(material: Material): boolean {
  if (!material.visible) return false
  if (material.transparent && material.opacity < 1) return false
  if (material instanceof MeshPhysicalMaterial && material.transmission > 0) return false
  return true
}

/** A mesh's materials, one or several (geometry groups). */
const materialsOf = (mesh: Mesh): Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])

/** Whether a mesh with these materials is solid: any one solid material is enough, as the BVH takes the whole mesh. */
export const solidMaterials = (mesh: Mesh): boolean => materialsOf(mesh).some(solid)

/**
 * The meshes under `root` the rays trace: visible all the way up, with triangles, solid (see `solid`), and either
 * casting a shadow or part of the scenery and taking shadows. The sky is never one. A mesh inside a mesh already taken is
 * skipped, because the BVH packs a mesh's children with it.
 */
export function giMeshes(root: Object3D): Mesh[] {
  const found: Mesh[] = []
  const visit = (object: Object3D, scenery: boolean, insideMesh: boolean) => {
    if (!object.visible) return
    const inScenery = scenery || object.userData.scenery === true
    const mesh = object as Mesh & { isSkyMesh?: boolean; isSky?: boolean }
    const take =
      !insideMesh &&
      mesh.isMesh === true &&
      !mesh.isSkyMesh &&
      !mesh.isSky &&
      !!mesh.geometry?.attributes.position &&
      trianglesOf(mesh.geometry) > 0 &&
      (mesh.castShadow || (inScenery && mesh.receiveShadow)) &&
      solidMaterials(mesh)
    if (take) found.push(mesh)
    for (const child of object.children) visit(child, inScenery, insideMesh || take)
  }
  visit(root, false, false)
  return found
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

/**
 * A cheap fingerprint of what the rays see: each mesh and its geometry (uuid), the versions of its geometry's position
 * and index data, and its world matrix. Any change means the BVH no longer matches the scene.
 */
export function meshSignature(meshes: Mesh[]): string {
  let hash = 2166136261
  for (const mesh of meshes) {
    hash = mixString(hash, mesh.uuid)
    hash = mixString(hash, mesh.geometry.uuid)
    hash = mix(hash, versionOf(mesh.geometry.attributes.position))
    hash = mix(hash, versionOf(mesh.geometry.index))
    hash = mix(hash, (mesh as Mesh & { count?: number }).count ?? 1)
    for (const element of mesh.matrixWorld.elements) {
      floatWords[0] = element
      hash = mix(hash, floatBits[0])
    }
  }
  return `${meshes.length}:${hash.toString(16)}`
}
