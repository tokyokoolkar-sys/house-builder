// Texture coordinates in metres for surfaces the geometry builders leave without usable ones.
import { BufferAttribute, Vector2, Vector3, type BufferGeometry, type ExtrudeGeometry, type UVGenerator } from 'three'

type Attribute = ReturnType<BufferGeometry['getAttribute']>

/** Where a geometry is drawn, for its upright faces' texture (SPEC v43 J2). */
export interface UprightPlace {
  /** the height its mesh is placed at, so v counts from the house's ground (y = 0); left out, 0 */
  lift?: number
}

/**
 * Lays a texture on the upright faces of the geometry (or of every group of one material): u runs along the face
 * at its position in the house, v up from the house's ground (y = 0, the mesh placed `lift` up), both in metres, so a
 * pattern lines up from face to face. Other faces keep their coordinates. Safe to run again on the same geometry.
 */
export function uprightFaceUVs(geometry: BufferGeometry, group?: number, { lift = 0 }: UprightPlace = {}): BufferGeometry {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  let uv = geometry.getAttribute('uv')
  if (!uv) {
    uv = new BufferAttribute(new Float32Array(position.count * 2), 2)
    geometry.setAttribute('uv', uv)
  }
  const all = { start: 0, count: index ? index.count : position.count }
  const ranges = group === undefined ? [all] : geometry.groups.filter((g) => g.materialIndex === group)
  for (const { start, count } of ranges) layUpright(position, uv, (i) => (index ? index.getX(i) : i), start, count, lift)
  uv.needsUpdate = true
  return geometry
}

function layUpright(position: Attribute, uv: Attribute, vertex: (i: number) => number, start: number, count: number, lift: number) {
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
    for (const v of [a, b, c]) uv.setXY(v, position.getX(v) * tx + position.getZ(v) * tz, position.getY(v) + lift)
  }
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

/**
 * v19: a column's cylinder laid so a grain (drawn along u) runs up it: on its round side u is metres up the axis and v
 * metres round the girth. Its two end discs keep roundUVs' coordinates.
 */
export function axialRoundUVs(geometry: BufferGeometry, diameter: number, height: number): BufferGeometry {
  roundUVs(geometry, diameter, height)
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.5) continue
    uv.setXY(i, uv.getY(i), uv.getX(i))
  }
  uv.needsUpdate = true
  return geometry
}

const spot = (x: number, y: number) => `${x.toFixed(6)},${y.toFixed(6)}`

/**
 * v19: texture coordinates for an extruded outline (an ExtrudeGeometry's UVGenerator). Its top and bottom are laid by
 * their shape coordinates, as three's own generator does; each side runs u along the outline, in metres round it from
 * its first corner, and v across the side (1 less the depth, as three's), so an edge at 45° shows the pattern at the
 * same scale as one along an axis. Three's own lays u by x or y alone, which a slanting edge stretches.
 */
export function outlineRunUVs(outline: readonly Vector2[]): UVGenerator {
  const around = new Map<string, number>()
  let run = 0
  outline.forEach((p, i) => {
    if (!around.has(spot(p.x, p.y))) around.set(spot(p.x, p.y), run)
    run += p.distanceTo(outline[(i + 1) % outline.length])
  })
  const perimeter = run
  const at = (vertices: ArrayLike<number>, i: number) => ({ x: vertices[i * 3], y: vertices[i * 3 + 1], z: vertices[i * 3 + 2] })
  return {
    generateTopUV(_geometry: ExtrudeGeometry, vertices: number[], a: number, b: number, c: number) {
      return [a, b, c].map((i) => new Vector2(vertices[i * 3], vertices[i * 3 + 1]))
    },
    generateSideWallUV(_geometry: ExtrudeGeometry, vertices: number[], a: number, b: number, c: number, d: number) {
      // a and d stand over one corner of the outline, b and c over the next one round.
      const [pa, pb, pc, pd] = [a, b, c, d].map((i) => at(vertices, i))
      const length = Math.hypot(pb.x - pa.x, pb.y - pa.y)
      const ua = around.get(spot(pa.x, pa.y)) ?? 0
      const known = around.get(spot(pb.x, pb.y)) ?? ua + length
      // Across the outline's first corner the run starts again: the side's far end is a whole perimeter on (or back).
      const ub = [known, known + perimeter, known - perimeter].reduce((best, u) => (Math.abs(Math.abs(u - ua) - length) < Math.abs(Math.abs(best - ua) - length) ? u : best))
      return [new Vector2(ua, 1 - pa.z), new Vector2(ub, 1 - pb.z), new Vector2(ub, 1 - pc.z), new Vector2(ua, 1 - pd.z)]
    },
  }
}

/** A cylinder's own 0..1 coordinates stretched to its girth and height in metres. */
export function roundUVs(geometry: BufferGeometry, diameter: number, height: number): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * diameter, uv.getY(i) * height)
  uv.needsUpdate = true
  return geometry
}
