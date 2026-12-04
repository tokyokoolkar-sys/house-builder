// Turns a floor outline into a flat triangle mesh. Pure, tested.
import { ShapeUtils, Vector2 } from 'three'
import type { Vec2 } from '../../core/types'

export interface FloorTriangles {
  /** x, y, z per vertex; one vertex per node */
  positions: Float32Array
  /** metres: u = x, v = z, so a texture tile is the same size on every floor */
  uvs: Float32Array
  indices: Uint32Array
}

/**
 * Ear clipping on the x/z plane. Earcut's output keeps the input's winding, so
 * a clockwise outline comes out with its faces pointing down; each triangle is
 * flipped where needed so every face points up.
 */
export function floorTriangles(nodes: readonly Vec2[], y: number): FloorTriangles {
  const contour = nodes.map((p) => new Vector2(p.x, p.z))
  const faces = ShapeUtils.triangulateShape(contour, [])

  const positions = new Float32Array(nodes.length * 3)
  const uvs = new Float32Array(nodes.length * 2)
  nodes.forEach(({ x, z }, i) => {
    positions.set([x, y, z], i * 3)
    uvs.set([x, z], i * 2)
  })

  const indices: number[] = []
  for (const [a, b, c] of faces) {
    // Twice the signed area of (a, b, c) in x/z; positive means the face points down.
    const twice = (nodes[b].x - nodes[a].x) * (nodes[c].z - nodes[a].z) - (nodes[b].z - nodes[a].z) * (nodes[c].x - nodes[a].x)
    indices.push(a, twice > 0 ? c : b, twice > 0 ? b : c)
  }
  return { positions, uvs, indices: Uint32Array.from(indices) }
}
