// The scene seen through its pick tags: what a ray hits, which meshes draw an object, and the
// faces of one part. Scene walks here happen on a change or a pointer move, never as a matter of course.
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, Vector3, type Intersection, type Material, type Object3D, type Raycaster } from 'three'
import { partOf, pickOf, sameSelection, type PartName, type PickTag } from '../../core/pick'
import type { HouseDoc, Selection, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { liftSelection } from '../../features/repeat/members'
import { roomAt, roomSelectionAt } from '../../features/rooms/roomFinish'
import { roomsFor } from '../../features/walls/useRooms'

export interface PickHit {
  /** what is drawn there; the group of a railing that was only just missed */
  mesh: Object3D
  tag: PickTag
  part: PartName | undefined
  /** where on the ground plane the ray met it */
  point: Vec2
  /** v56 (SPEC v56 rule 4): which triangle of the mesh, by its number; a slab's sides are told apart by it */
  face?: number
}

function shown(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false
  return true
}

/** A mesh's first material; undefined for a mesh with none (an empty list). */
const materialOf = (mesh: Mesh): Material | undefined => (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)

/**
 * The nearest tagged mesh along the ray. A void is taken by its unseen pick surface, as a click takes it. v55: `beside` finds
 * what a click that hits only these is on all the same (railings/nearMiss).
 */
export function pickHit(raycaster: Raycaster, scene: Object3D, beside?: (hits: readonly Intersection[]) => Intersection | null): PickHit | null {
  const hits = raycaster.intersectObject(scene, true)
  const near = beside?.(hits)
  const nearTag = near && pickOf(near.object)
  if (near && nearTag) return { mesh: near.object, tag: nearTag, part: partOf(near), point: { x: near.point.x, z: near.point.z } }
  for (const hit of hits) {
    const mesh = hit.object
    if (!(mesh instanceof Mesh) || !shown(mesh)) continue
    if (!materialOf(mesh)?.visible && mesh.name !== 'void-pick') continue
    const tag = pickOf(mesh)
    if (tag) return { mesh, tag, part: partOf(hit), point: { x: hit.point.x, z: hit.point.z }, face: hit.faceIndex ?? undefined }
  }
  return null
}

/**
 * The object a hit belongs to, as a selection; null for a point of a slab that is in no room. A repeat's copy or
 * member is its repeat, as a click would select it (SPEC v12 rule 3).
 */
export function selectionOf(doc: HouseDoc, tag: PickTag, point: Vec2): Selection | null {
  if ('room' in tag) return roomSelectionAt(doc, tag.room.levelId, point) ?? null
  return liftSelection(doc, [tag.selection], useUI.getState().selected)[0]
}

/** Whether a mesh tagged `tag` draws the selected object. */
function draws(doc: HouseDoc, tag: PickTag, selection: Selection): boolean {
  if (!('room' in tag)) return sameSelection(doc, tag.selection, selection)
  if (selection.kind !== 'room' || selection.levelId !== tag.room.levelId) return false
  return roomAt(roomsFor(doc, selection.levelId), selection.at)?.id === tag.room.id
}

/** Handles and lines are drawn over everything and are no part of the object's shape. */
function isSolid(mesh: Mesh): boolean {
  const material = materialOf(mesh)
  return !!material && material.visible && material.depthTest && !('isLineSegments2' in mesh)
}

/** The drawn meshes of these objects. The outline effect marks meshes one by one, never their parents. */
export function meshesOf(scene: Object3D, doc: HouseDoc, selections: readonly Selection[]): Mesh[] {
  const found: Mesh[] = []
  if (!selections.length) return found
  scene.traverse((object) => {
    if (!(object instanceof Mesh) || !shown(object) || !isSolid(object)) return
    const tag = pickOf(object)
    if (tag && selections.some((selection) => draws(doc, tag, selection))) found.push(object)
  })
  return found
}

/** The corners laid out at each instance of an instanced mesh (a repeat's copies, SPEC v12), in the mesh's own coordinates. */
function everyInstance(mesh: InstancedMesh, corners: readonly number[]): number[] {
  const placed: number[] = []
  const matrix = new Matrix4()
  const point = new Vector3()
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, matrix)
    for (let i = 0; i < corners.length; i += 3) {
      point.set(corners[i], corners[i + 1], corners[i + 2]).applyMatrix4(matrix)
      placed.push(point.x, point.y, point.z)
    }
  }
  return placed
}

/** The faces of `mesh` that are `part`, in the mesh's own coordinates; null when it has none. */
export function partGeometry(mesh: Mesh, part: PartName): BufferGeometry | null {
  const { geometry } = mesh
  const position = geometry.getAttribute('position')
  if (!position) return null
  const index = geometry.getIndex()
  const total = index ? index.count : position.count
  // A mesh with one material ignores its geometry's groups, as a ray does.
  const groups = Array.isArray(mesh.material) && geometry.groups.length ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }]
  const corners: number[] = []
  for (const { start, count, materialIndex = 0 } of groups) {
    if (partOf({ object: mesh, face: { materialIndex } as never }) !== part) continue
    for (let i = start; i < Math.min(start + count, total); i++) {
      const vertex = index ? index.getX(i) : i
      corners.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
    }
  }
  if (!corners.length) return null
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(mesh instanceof InstancedMesh ? everyInstance(mesh, corners) : corners, 3))
}
