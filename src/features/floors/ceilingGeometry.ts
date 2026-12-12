// A room's ceiling: the room's polygon less the holes of the slab above, as flat triangles facing down.
import { BufferAttribute, BufferGeometry } from 'three'
import type { Vec2 } from '../../core/types'
import { slabTriangles } from './slab'

/** At y = 0 (a mesh stands it where it hangs). UVs in metres, as the floors. */
export function ceilingGeometry(polygon: readonly Vec2[], holes: readonly Vec2[][]): BufferGeometry {
  // The slab's first group is its top, its second starts with the same triangles wound downwards: the ceiling.
  const { positions, uvs, groups } = slabTriangles(polygon, holes, 0, 0)
  const corners = groups[0].count
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions.slice(corners * 3, corners * 6), 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs.slice(corners * 2, corners * 4), 2))
  geometry.computeVertexNormals()
  return geometry
}

/** how thick a ceiling is made for a cut, which needs a closed solid; only its downward face is ever drawn */
export const CEILING_SOLID_THICKNESS = 0.01
/** the groups of a ceiling's solid: the downward face, drawn; the rest, which only closes it */
export const CEILING_FACE = 0
export const CEILING_REST = 1

/**
 * A ceiling as a thin closed solid for a cut (SPEC v14 rule 17): the downward face at y = 0 in group
 * CEILING_FACE, the same triangles as ceilingGeometry, and its top and sides CEILING_SOLID_THICKNESS above in CEILING_REST.
 */
export function ceilingSolid(polygon: readonly Vec2[], holes: readonly Vec2[][]): BufferGeometry {
  const { positions, uvs, groups } = slabTriangles(polygon, holes, 0, CEILING_SOLID_THICKNESS)
  const corners = groups[0].count
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  // The slab's top first, then its underside (the ceiling's face), then its sides.
  geometry.addGroup(0, corners, CEILING_REST)
  geometry.addGroup(corners, corners, CEILING_FACE)
  geometry.addGroup(corners * 2, positions.length / 3 - corners * 2, CEILING_REST)
  return geometry
}

/** v13: a room's floor with holes (the pits of sunken floors), facing up at height y. */
export function holedFloorGeometry(polygon: readonly Vec2[], holes: readonly Vec2[][], y: number): BufferGeometry {
  // The slab's first group is its top, facing up.
  const { positions, uvs, groups } = slabTriangles(polygon, holes, y, y)
  const corners = groups[0].count
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions.slice(0, corners * 3), 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs.slice(0, corners * 2), 2))
  geometry.computeVertexNormals()
  return geometry
}
