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
