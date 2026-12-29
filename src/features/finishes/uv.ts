// Texture coordinates in metres for surfaces the geometry builders leave without usable ones.
import { BufferAttribute, Vector2, Vector3, type BufferGeometry, type ExtrudeGeometry, type Matrix4, type UVGenerator } from 'three'
import type { Vec2 } from '../../core/types'
import { type LaidFace, layRuns, type PlanFace, type RunLookup } from './runs'

/** Where a geometry is drawn, for its upright faces' texture (SPEC v43 J2). */
export interface UprightPlace {
  /** the height its mesh is placed at, so v counts from the house's ground (y = 0); left out, 0 */
  lift?: number
  /** where its mesh stands in the house, when it is turned or moved across too (lift is then left out) */
  world?: Matrix4
  /** the runs its faces take u from where they lie in one (its level's walls', then its floors' edges), in that order */
  runs?: readonly RunLookup[]
}

/** One upright triangle: its corners' indices, where they stand in plan and how high, and the way it faces. */
interface Upright {
  corners: [number, number, number]
  plan: Vec2[]
  ys: number[]
  n: Vec2
}

/**
 * Lays a texture on the upright faces of the geometry (or of every group of one material), in metres: v up from the
 * house's ground, u along the face to your right as you face it (SPEC v43 J2). A face lying in one of the `runs` takes
 * u from it; any other runs on through the geometry's own faces joined without a real corner (runs.ts), its longest
 * face at its place in the house, so a pattern lines up from face to face and from part to part. Other faces keep their
 * coordinates. Safe to run again on the same geometry.
 */
export function uprightFaceUVs(geometry: BufferGeometry, group?: number, { lift = 0, world, runs = [] }: UprightPlace = {}): BufferGeometry {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  let uv = geometry.getAttribute('uv')
  if (!uv) {
    uv = new BufferAttribute(new Float32Array(position.count * 2), 2)
    geometry.setAttribute('uv', uv)
  }
  const all = { start: 0, count: index ? index.count : position.count }
  const ranges = group === undefined ? [all] : geometry.groups.filter((g) => g.materialIndex === group)
  const vertex = (i: number) => (index ? index.getX(i) : i)
  const at = new Vector3()
  const place = (i: number) => (world ? at.fromBufferAttribute(position, i).applyMatrix4(world) : at.set(position.getX(i), position.getY(i) + lift, position.getZ(i)))
  const faces: Upright[] = []
  for (const { start, count } of ranges)
    for (let i = start; i + 2 < start + count; i += 3) {
      const corners: [number, number, number] = [vertex(i), vertex(i + 1), vertex(i + 2)]
      const points = corners.map((k) => place(k).clone())
      const [a, b, c] = points
      const [ux, uy, uz] = [b.x - a.x, b.y - a.y, b.z - a.z]
      const [vx, vy, vz] = [c.x - a.x, c.y - a.y, c.z - a.z]
      // The face normal; a face leaning more than 45 degrees off upright is a top or underside.
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const horizontal = Math.hypot(nx, nz)
      if (horizontal < Math.abs(ny) || horizontal === 0) continue
      faces.push({ corners, plan: points.map((p) => ({ x: p.x, z: p.z })), ys: points.map((p) => p.y), n: { x: nx / horizontal, z: nz / horizontal } })
    }
  // Each flat piece takes one line of u (so u keeps its scale over it): from the runs it lies in, carried on between
  // (runs.ts), else its own.
  const { pieces, pieceOf } = flatPieces(faces)
  const laid = layRuns(pieces, runs)
  const lines = new Map(laid.map((face) => [face.source, face]))
  // Where its runs start again, and where the runs it takes u from do (the breaks it shows), each with the heights of the
  // pieces showing it.
  const heights = new Map<number, [number, number]>()
  for (const face of faces) {
    const piece = pieceOf.get(face)
    if (piece === undefined) continue
    const [low, high] = heights.get(piece) ?? [Infinity, -Infinity]
    heights.set(piece, [Math.min(low, ...face.ys), Math.max(high, ...face.ys)])
  }
  const breaks = new Map<LaidFace, [number, number]>()
  for (const face of laid) {
    const ys = heights.get(face.source)
    if (!ys) continue
    for (const at of [face.breaks ? face : null, face.from?.breaks ? face.from : null]) {
      if (!at) continue
      const was = breaks.get(at)
      breaks.set(at, was ? [Math.min(was[0], ys[0]), Math.max(was[1], ys[1])] : ys)
    }
  }
  for (const face of faces) {
    // A sliver with no length along its plane: at its place, as a face on its own.
    const { c, d } = lines.get(pieceOf.get(face) ?? -1) ?? { c: 0, d: { x: face.n.z, z: -face.n.x } }
    face.corners.forEach((k, j) => uv.setXY(k, c + face.plan[j].x * d.x + face.plan[j].z * d.z, face.ys[j]))
  }
  // Where a closed run it was laid by starts again, for the fit check (the one break J2 allows such a run).
  // A copy of the user data: a cloned geometry shares its source's.
  geometry.userData = { ...geometry.userData }
  if (breaks.size) geometry.userData.runBreaks = [...breaks].map(([{ a, n }, y]): RunBreak => ({ x: a.x, z: a.z, n: { x: n.x, z: n.z }, y }))
  else delete geometry.userData.runBreaks
  uv.needsUpdate = true
  return geometry
}

/** Where a run starts again: a plan point, the way the run faces there, and the heights of the faces showing it (geometry.userData.runBreaks). */
export interface RunBreak {
  x: number
  z: number
  n: Vec2
  y: [number, number]
}

/** Faces this close in the way they face (unit vectors' parts) and across (metres) are one plane. */
const SAME_TURN = 2e-3
const SAME_PLANE = 0.001

/** A plane's bin: the way it faces and how far out, each in steps of the tolerance, as one number. */
const binOf = (xi: number, zi: number, oi: number) => xi + 600 + 1201 * (zi + 600 + 1201 * oi)

/**
 * The upright faces' flat pieces: in each plane (bins so a neighbouring bin is looked in too), the stretches its faces
 * cover along it, touching ones as one; and each face's piece.
 */
function flatPieces(faces: readonly Upright[]): { pieces: PlanFace[]; pieceOf: Map<Upright, number> } {
  const planes = new Map<number, { n: Vec2; off: number; faces: Upright[] }[]>()
  for (const face of faces) {
    const { n } = face
    const off = n.x * face.plan[0].x + n.z * face.plan[0].z
    const [xi, zi, oi] = [Math.round(n.x / SAME_TURN), Math.round(n.z / SAME_TURN), Math.round(off / SAME_PLANE)]
    let plane: { n: Vec2; off: number; faces: Upright[] } | undefined
    for (let x = xi - 1; x <= xi + 1 && !plane; x++)
      for (let z = zi - 1; z <= zi + 1 && !plane; z++)
        for (let o = oi - 1; o <= oi + 1 && !plane; o++)
          plane = planes.get(binOf(x, z, o))?.find((p) => Math.abs(p.n.x - n.x) <= SAME_TURN && Math.abs(p.n.z - n.z) <= SAME_TURN && Math.abs(p.off - off) <= SAME_PLANE)
    if (plane) plane.faces.push(face)
    else {
      const key = binOf(xi, zi, oi)
      const list = planes.get(key)
      if (list) list.push({ n, off, faces: [face] })
      else planes.set(key, [{ n, off, faces: [face] }])
    }
  }
  const pieces: PlanFace[] = []
  const pieceOf = new Map<Upright, number>()
  for (const list of planes.values())
    for (const { n, off, faces: inPlane } of list) {
      const d = { x: n.z, z: -n.x }
      const spans = inPlane
        .map((face) => {
          const [p, q, r] = face.plan.map((p) => p.x * d.x + p.z * d.z)
          return { face, from: Math.min(p, q, r), to: Math.max(p, q, r) }
        })
        .sort((p, q) => p.from - q.from)
      let open: { from: number; to: number; faces: Upright[] } | null = null
      const close = () => {
        if (!open) return
        const point = (s: number) => ({ x: n.x * off + d.x * s, z: n.z * off + d.z * s })
        for (const face of open.faces) pieceOf.set(face, pieces.length)
        pieces.push({ a: point(open.from), b: point(open.to), facing: n })
      }
      for (const span of spans) {
        if (open && span.from <= open.to + SAME_PLANE) {
          open.to = Math.max(open.to, span.to)
          open.faces.push(span.face)
        } else {
          close()
          open = { from: span.from, to: span.to, faces: [span.face] }
        }
      }
      close()
    }
  return { pieces, pieceOf }
}

/**
 * Lays a texture on a box in metres, from the shape's own size: each face is mapped by its two
 * dimensions, the longer one along u, so a grain runs along every board and rail and is never stretched. v57: with `up` it
 * runs up all four sides, however wide they are.
 */
export function metricUVs(geometry: BufferGeometry, up = false): BufferGeometry {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new Vector3())
  for (let i = 0; i < uv.count; i++) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))]
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    // The two axes that run across this face, and their extent.
    const lies = ny >= nx && ny >= nz
    const across: [number, number, number, number] =
      lies ? [x, z, size.x, size.z] : nx >= nz ? [z, y, size.z, size.y] : [x, y, size.x, size.y]
    const [p, q, sp, sq] = across
    if (sp >= sq && (lies || !up)) uv.setXY(i, p, q)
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
