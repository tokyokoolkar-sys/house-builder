// Glass texture coordinates (SPEC v21 rule R5): metres, u along the pane and v up it, whatever the pane's shape.
import type { BufferGeometry } from 'three'

/**
 * Lays a pane's coordinates in metres with v always up its height. metricUVs, which the boxes are made with, puts a face's
 * longer side along u, so a tall pane's ribs would run across it and a wide one's up it; a pattern must keep one way up.
 * The pane's two faces (across z) take x and y, its edges z and y, its top and bottom x and z. Only the coordinates
 * change: the points stay where they are.
 */
export function glassUVs(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  if (!uv || !normal) return geometry
  for (let i = 0; i < uv.count; i++) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))]
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    if (nz >= nx && nz >= ny) uv.setXY(i, x, y)
    else if (nx >= ny) uv.setXY(i, z, y)
    else uv.setXY(i, x, z)
  }
  uv.needsUpdate = true
  return geometry
}
