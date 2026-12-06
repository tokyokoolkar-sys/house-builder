// Texture coordinates in metres for surfaces the geometry builders leave without usable ones.
import { BufferAttribute, Vector3, type BufferGeometry } from 'three'

/**
 * Lays a texture on the upright faces of the geometry (or of one material group): u runs along the face
 * at its position in the house, v up from y = 0, both in metres, so a pattern lines up from face to face.
 * Other faces keep their coordinates. Safe to run again on the same geometry.
 */
export function uprightFaceUVs(geometry: BufferGeometry, group?: number): BufferGeometry {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  let uv = geometry.getAttribute('uv')
  if (!uv) {
    uv = new BufferAttribute(new Float32Array(position.count * 2), 2)
    geometry.setAttribute('uv', uv)
  }
  const range = group === undefined ? undefined : geometry.groups.find((g) => g.materialIndex === group)
  if (group !== undefined && !range) return geometry
  const start = range?.start ?? 0
  const count = range?.count ?? (index ? index.count : position.count)
  const vertex = (i: number) => (index ? index.getX(i) : i)
  for (let i = start; i + 2 < start + count; i += 3) {
    const [a, b, c] = [vertex(i), vertex(i + 1), vertex(i + 2)]
    const ux = position.getX(b) - position.getX(a)
    const uy = position.getY(b) - position.getY(a)
    const uz = position.getZ(b) - position.getZ(a)
    const vx = position.getX(c) - position.getX(a)
    const vy = position.getY(c) - position.getY(a)
    const vz = position.getZ(c) - position.getZ(a)
    // The face normal; a face leaning more than 45 degrees off upright is a top or underside.
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const horizontal = Math.hypot(nx, nz)
    if (horizontal < Math.abs(ny) || horizontal === 0) continue
    // Along the face: the normal turned a quarter about the vertical.
    const tx = -nz / horizontal
    const tz = nx / horizontal
    for (const v of [a, b, c]) uv.setXY(v, position.getX(v) * tx + position.getZ(v) * tz, position.getY(v))
  }
  uv.needsUpdate = true
  return geometry
}

/**
 * Lays a texture on a box in metres, from the shape's own size: each face is mapped by its two
 * dimensions, the longer one along u, so a grain runs along every board and rail and is never stretched.
 */
export function metricUVs(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new Vector3())
  for (let i = 0; i < uv.count; i++) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))]
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    // The two axes that run across this face, and their extent.
    const across: [number, number, number, number] =
      ny >= nx && ny >= nz ? [x, z, size.x, size.z] : nx >= nz ? [z, y, size.z, size.y] : [x, y, size.x, size.y]
    const [p, q, sp, sq] = across
    if (sp >= sq) uv.setXY(i, p, q)
    else uv.setXY(i, q, p)
  }
  uv.needsUpdate = true
  return geometry
}

/** A cylinder's own 0..1 coordinates stretched to its girth and height in metres. */
export function roundUVs(geometry: BufferGeometry, diameter: number, height: number): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * diameter, uv.getY(i) * height)
  uv.needsUpdate = true
  return geometry
}
