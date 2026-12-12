// v18: a piece is picked by its body box, not by its drawn triangles (SPEC v18 rule 4). The massing has open parts
// (a WC's bowl, a bath's hollow, between a chair's legs) that a ray would pass through to the floor behind, and a
// press there must still select, drag or measure the piece.
import { Box3, Matrix4, Mesh, Ray, Vector3, type Intersection, type Raycaster } from 'three'
import type { Furniture } from '../../core/types'
import { isPlant } from './plants'

const inverse = new Matrix4()
const local = new Ray()
const entry = new Vector3()

/**
 * A mesh raycast that tests the ray against the piece's body (w × d × h in its own frame: centred on x and z, y from 0
 * up), as the mesh is placed (turned, lifted; a mirror leaves the symmetric box as it is). A hit is reported where the
 * ray enters the box, with the mesh as its object.
 */
/**
 * How a piece's mesh is picked: by its body box (bodyRaycast); v19: a plant by its drawn mesh (SPEC v19 rule 8), so a
 * click under a tree's canopy, away from its trunk, falls through to what is below.
 */
export function pieceRaycast(piece: Pick<Furniture, 'kind' | 'width' | 'depth' | 'height'>): Mesh['raycast'] {
  return isPlant(piece.kind) ? Mesh.prototype.raycast : bodyRaycast(piece)
}

export function bodyRaycast({ width, depth, height }: Pick<Furniture, 'width' | 'depth' | 'height'>) {
  const box = new Box3(new Vector3(-width / 2, 0, -depth / 2), new Vector3(width / 2, height, depth / 2))
  return function raycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
    inverse.copy(this.matrixWorld).invert()
    local.copy(raycaster.ray).applyMatrix4(inverse)
    if (!local.intersectBox(box, entry)) return
    const point = entry.clone().applyMatrix4(this.matrixWorld)
    const distance = raycaster.ray.origin.distanceTo(point)
    if (distance < raycaster.near || distance > raycaster.far) return
    intersects.push({ distance, point, object: this })
  }
}
