// v55 (SPEC v55 rules 15 and 20): the shapes of a style's parts, laid in metres with the grain along each piece. Equal boxes,
// bars and panes are instances of one shape; all the rest of one stuff is one geometry. Pure three.js.
import { Box3, BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three'
import type { BoxPart, FlatPart, NosePart, Part, Place, PlatePart, PointPart, PrismPart, RailPart, RimPart, RoundPart, SlabPart, Stuff } from './parts'

export interface PartMesh {
  key: string
  of: Stuff
  /** not seen by the bounced light's rays (scene/gi UNTRACED) */
  thin: boolean
  geometry: BufferGeometry
  /** one of the geometry at each of these; absent: once, as it is */
  at?: Matrix4[]
  /** the glass: how thick */
  pane?: number
}

type Vec = [number, number, number]
type UV = [number, number]

/** fewer equal pieces than this are not worth a mesh of their own */
const INSTANCES = 4
/** corners of a round section's quarter */
const ROUND = 3

/** Triangles in a part's own frame, without shared corners. */
class Triangles {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly uvs: number[] = []

  /** a flat face, its corners in turn seen from outside (any convex outline) */
  face(corners: readonly Vec[], uv: (p: Vec) => UV): void {
    const [a, b, c] = corners
    const [u, v] = [
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    ]
    const n: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const size = Math.hypot(...n)
    if (size < 1e-12) return
    const normal: Vec = [n[0] / size, n[1] / size, n[2] / size]
    for (let i = 2; i < corners.length; i++) this.triangle([corners[0], corners[i - 1], corners[i]], [normal, normal, normal], uv)
  }

  triangle(corners: readonly [Vec, Vec, Vec], normals: readonly [Vec, Vec, Vec], uv: (p: Vec, i: number) => UV): void {
    for (let i = 0; i < 3; i++) {
      const [p, n] = [corners[i], normals[i]]
      const at = uv(p, i)
      this.positions.push(p[0], p[1], p[2])
      this.normals.push(n[0], n[1], n[2])
      this.uvs.push(at[0], at[1])
    }
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2))
    return geometry
  }
}

/** Every step's own piece of the wood: its texture starts elsewhere by where the piece stands. */
const cutFrom = ({ x, y, z }: Place) => (x * 3.1 + y * 7.3 + z * 5.7) % 1

/** A closed outline seen from the front (x to the right, y up) as a solid from z0 to z1. */
function extrude(out: Triangles, outline: readonly [number, number][], z0: number, z1: number, face: (p: Vec) => UV, side: (p: Vec, run: number) => UV): void {
  const points = outline.map(([x, y]) => new Vector2(x, y))
  const turned = ShapeUtils.isClockWise(points) ? [...outline].reverse() : outline
  const contour = turned.map(([x, y]) => new Vector2(x, y))
  for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
    const [p, q, r] = [a, b, c].map((i) => turned[i])
    out.face([[...p, z1], [...q, z1], [...r, z1]], face)
    out.face([[...r, z0], [...q, z0], [...p, z0]], face)
  }
  let run = 0
  turned.forEach(([x, y], i) => {
    const [x2, y2] = turned[(i + 1) % turned.length]
    const [from, long] = [run, Math.hypot(x2 - x, y2 - y)]
    run += long
    out.face([[x, y, z1], [x, y, z0], [x2, y2, z0], [x2, y2, z1]], (p) => side(p, from + Math.hypot(p[0] - x, p[1] - y)))
  })
}

function box(out: Triangles, { size, bevel = 0 }: BoxPart): void {
  const [x, y, z] = [size[0] / 2, size[1] / 2, size[2] / 2]
  const b = Math.min(bevel, x / 2, z / 2)
  const outline: [number, number][] = b > 0 ? [[-x + b, -z], [x - b, -z], [x, -z + b], [x, z - b], [x - b, z], [-x + b, z], [-x, z - b], [-x, -z + b]] : [[-x, -z], [x, -z], [x, z], [-x, z]]
  const upright = size[1] >= Math.max(size[0], size[2])
  // Up the longest way: a post's grain runs up it, a lying piece's along it.
  const lying = size[0] >= size[2]
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length]
    const along = (p: Vec) => Math.hypot(p[0] - ax, p[2] - az)
    out.face([[ax, -y, az], [ax, y, az], [bx, y, bz], [bx, -y, bz]], (p) => (upright ? [p[1], along(p)] : [along(p), p[1]]))
  })
  const flat = (p: Vec): UV => (lying ? [p[0], p[2]] : [p[2], p[0]])
  out.face(outline.map(([px, pz]): Vec => [px, y, pz]).reverse(), flat)
  out.face(outline.map(([px, pz]): Vec => [px, -y, pz]), flat)
}

function plate(out: Triangles, { size: [depth, height, width], bevel }: PlatePart): void {
  // Its outline at the wall, where its edge begins to turn, and at its front.
  const ring = (x: number, less: number): Vec[] => {
    const [y, z] = [height / 2 - less, width / 2 - less]
    return [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]
  }
  const rings = [ring(0, 0), ring(depth - bevel, 0), ring(depth, bevel)]
  const uv = (p: Vec): UV => [p[2], p[1] + p[0]]
  for (const [a, b] of [[rings[0], rings[1]], [rings[1], rings[2]]])
    a.forEach((p, i) => out.face([p, a[(i + 1) % 4], b[(i + 1) % 4], b[i]], uv))
  out.face(rings[2], uv)
  out.face([...rings[0]].reverse(), uv)
}

function point(out: Triangles, { size: [length, height, width] }: PointPart): void {
  const [x, z] = [length / 2, width / 2]
  // A long one has a ridge, so that all four slopes are as steep.
  const [rx, rz] = [Math.max(0, x - z), Math.max(0, z - x)]
  const base: Vec[] = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]]
  const top: Vec[] = [[-rx, height, -rz], [rx, height, -rz], [rx, height, rz], [-rx, height, rz]]
  base.forEach((a, i) => {
    const j = (i + 1) % 4
    const same = Math.hypot(top[i][0] - top[j][0], top[i][2] - top[j][2]) < 1e-6
    out.face(same ? [a, top[i], base[j]] : [a, top[i], top[j], base[j]], (p) => [i % 2 ? p[2] : p[0], p[1]])
  })
}

function round(out: Triangles, { radius, length, axis }: RoundPart): void {
  const sides = radius < 0.01 ? 8 : 16
  const h = length / 2
  const turn = ([x, y, z]: Vec): Vec => (axis === 'up' ? [x, y, z] : [x, -z, y])
  const ring = Array.from({ length: sides }, (_, i): [number, number] => [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)])
  const girth = Math.PI * 2 * radius
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % sides]
    const [n, m] = [turn([ax, 0, az]), turn([bx, 0, bz])]
    const [p, q, r, s] = [turn([ax * radius, -h, az * radius]), turn([ax * radius, h, az * radius]), turn([bx * radius, h, bz * radius]), turn([bx * radius, -h, bz * radius])]
    const [u, v] = [(i / sides) * girth, ((i + 1) / sides) * girth]
    const uvs: UV[] = [[0, u], [length, u], [length, v], [0, v]]
    out.triangle([p, q, r], [n, n, m], (_, k) => uvs[k])
    out.triangle([p, r, s], [n, m, m], (_, k) => uvs[[0, 2, 3][k]])
  })
  const lid = (y: number) => ring.map(([x, z]): Vec => turn([x * radius, y, z * radius]))
  out.face(lid(h).reverse(), (p) => [p[0], p[2]])
  out.face(lid(-h), (p) => [p[0], p[2]])
}

function nose(out: Triangles, { at, size: [depth, thick, width] }: NosePart): void {
  const r = Math.min(thick / 2, depth, 0.0175)
  const z = width / 2
  const start = cutFrom(at)
  // The rounded front from its top to its foot, each corner with the way it faces.
  const arc: { p: [number, number]; n: [number, number] }[] = []
  for (const [cy, from] of [[-r, 90], [-thick + r, 180]] as const)
    for (let i = 0; i <= ROUND; i++) {
      const a = ((from + (90 * i) / ROUND) * Math.PI) / 180
      arc.push({ p: [r + r * Math.cos(a), cy + r * Math.sin(a)], n: [Math.cos(a), Math.sin(a)] })
    }
  let run = -(r * Math.PI) / 2
  for (let i = 1; i < arc.length; i++) {
    const [a, b] = [arc[i - 1], arc[i]]
    const long = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1])
    if (long < 1e-9) continue
    const [v, w] = [run, run + long]
    run += long
    const corners: Vec[] = [[...a.p, -z], [...b.p, -z], [...b.p, z], [...a.p, z]]
    const [n, m]: Vec[] = [[...a.n, 0], [...b.n, 0]]
    const uvs: UV[] = [[start - z, v], [start - z, w], [start + z, w], [start + z, v]]
    out.triangle([corners[0], corners[1], corners[2]], [n, m, m], (_, k) => uvs[k])
    out.triangle([corners[0], corners[2], corners[3]], [n, m, n], (_, k) => uvs[[0, 2, 3][k]])
  }
  const flat = (p: Vec): UV => [start + p[2], -p[0]]
  out.face([[r, 0, -z], [r, 0, z], [depth, 0, z], [depth, 0, -z]], flat)
  out.face([[r, -thick, z], [r, -thick, -z], [depth, -thick, -z], [depth, -thick, z]], flat)
  out.face([[depth, 0, z], [depth, -thick, z], [depth, -thick, -z], [depth, 0, -z]], (p) => [start + p[2], p[1]])
  const side: Vec[] = [...arc.map(({ p }): Vec => [p[0], p[1], z]), [depth, -thick, z], [depth, 0, z]]
  out.face(side, (p) => [p[0], p[1]])
  out.face(side.map(([x, y]): Vec => [x, y, -z]).reverse(), (p) => [p[0], p[1]])
}

/** A handrail's section round from the middle of its top: across, up (0 the top), and the way it faces. */
function railSection({ width, height, top, bottom }: RailPart['section']): { z: number; y: number; n: [number, number] }[] {
  const points: { z: number; y: number; n: [number, number] }[] = []
  const w = width / 2
  for (const [sz, sy, r, from] of [[1, 0, top, 90], [1, -1, bottom, 0], [-1, -1, bottom, -90], [-1, 0, top, -180]] as const) {
    const [cz, cy] = [sz * (w - r), sy === 0 ? -r : -height + r]
    if (r < 1e-6) {
      for (const a of [from, from - 90]) points.push({ z: cz, y: cy, n: [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)] })
      continue
    }
    for (let i = 0; i <= ROUND; i++) {
      const a = ((from - (90 * i) / ROUND) * Math.PI) / 180
      points.push({ z: cz + r * Math.cos(a), y: cy + r * Math.sin(a), n: [Math.cos(a), Math.sin(a)] })
    }
  }
  return points
}

/** Where a piece begins and ends `z` metres to its right; one shorter than its two cuts comes to a point there. */
function cutAt(length: number, skew: readonly [number, number], z: number): [number, number] {
  const [a, b] = [skew[0] * z, length + skew[1] * z]
  return a <= b ? [a, b] : [(a + b) / 2, (a + b) / 2]
}

function rail(out: Triangles, { length, climb, section, skew, from }: RailPart): void {
  const ring = railSection(section)
  const steep = Math.hypot(1, climb)
  const at = (end: 0 | 1, i: number): Vec => {
    const { z, y } = ring[i]
    const x = cutAt(length, skew, z)[end]
    return [x, climb * x + y, z]
  }
  const facing = ({ n: [nz, ny] }: (typeof ring)[number]): Vec => {
    const size = Math.hypot(climb * ny, ny, nz)
    return [(-climb * ny) / size, ny / size, nz / size]
  }
  let run = 0
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length
    const b = ring[j]
    const long = Math.hypot(b.z - a.z, b.y - a.y)
    if (long < 1e-9) return
    const [v, w] = [run, run + long]
    run += long
    const [n, m] = [facing(a), facing(b)]
    const corners = [at(0, i), at(0, j), at(1, j), at(1, i)] as const
    const uv = (p: Vec, across: number): UV => [from + p[0] * steep, across]
    out.triangle([corners[0], corners[1], corners[2]], [n, m, m], (p, k) => uv(p, k === 0 ? v : w))
    out.triangle([corners[0], corners[2], corners[3]], [n, m, n], (p, k) => uv(p, k === 1 ? w : v))
  })
  const end = (which: 0 | 1) => ring.map((_, i) => at(which, i))
  out.face(end(0).reverse(), (p) => [p[2], p[1]])
  out.face(end(1), (p) => [p[2], p[1]])
}

function slab(out: Triangles, { length, foot, head, thick, skew, from }: SlabPart): void {
  const t = thick / 2
  const at = (end: 0 | 1, up: 0 | 1, side: 1 | -1): Vec => {
    const x = cutAt(length, skew, side * t)[end]
    // The heights are the middle line's: a cut end follows the slope.
    const [y0, y1] = up ? head : foot
    return [x, y0 + ((y1 - y0) * x) / length, side * t]
  }
  const side = (p: Vec): UV => [from + p[0], p[1]]
  const lid = (p: Vec): UV => [from + p[0], p[2]]
  out.face([at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)], side)
  out.face([at(1, 0, -1), at(0, 0, -1), at(0, 1, -1), at(1, 1, -1)], side)
  out.face([at(0, 1, 1), at(1, 1, 1), at(1, 1, -1), at(0, 1, -1)], lid)
  out.face([at(0, 0, -1), at(1, 0, -1), at(1, 0, 1), at(0, 0, 1)], lid)
  out.face([at(0, 0, -1), at(0, 0, 1), at(0, 1, 1), at(0, 1, -1)], (p) => [p[2], p[1]])
  out.face([at(1, 0, 1), at(1, 0, -1), at(1, 1, -1), at(1, 1, 1)], (p) => [p[2], p[1]])
}

/** how far a pane's drawn edge stands out of the glass, whose own face lies there too */
const PROUD = 0.0003

function rim(out: Triangles, { length, foot, head, thick, ends }: RimPart): void {
  const t = thick / 2
  const flat = (p: Vec): UV => [p[2], p[1]]
  if (ends[0]) out.face([[-PROUD, foot[0], -t], [-PROUD, foot[0], t], [-PROUD, head[0], t], [-PROUD, head[0], -t]], flat)
  if (ends[1]) out.face([[length + PROUD, foot[1], t], [length + PROUD, foot[1], -t], [length + PROUD, head[1], -t], [length + PROUD, head[1], t]], flat)
  const [y0, y1] = [foot[0] - PROUD, foot[1] - PROUD]
  out.face([[0, y0, -t], [length, y1, -t], [length, y1, t], [0, y0, t]], (p) => [p[0], p[2]])
}

function prism(out: Triangles, { outline, width }: PrismPart): void {
  extrude(out, outline, -width / 2, width / 2, (p) => [p[0], p[1]], (p, run) => [p[2], run])
}

function flat(out: Triangles, { outline, top, thick, grain }: FlatPart): void {
  // On its side: x stays, z is the outline's own y, and up is the way it is extruded.
  const start = cutFrom({ ...outline[0], y: top, yaw: 0 })
  const lie = new Triangles()
  const along = grain === 'x' ? 0 : 1
  extrude(lie, outline.map((p): [number, number] => [p.x, p.z]), 0, thick, (p) => [start + p[along], p[1 - along]], (p, run) => [run, p[2]])
  // A mirror (y to z) turns every triangle round; its corners are put back in order.
  for (let i = 0; i < lie.positions.length; i += 9)
    for (const k of [0, 6, 3]) {
      const [x, z, y] = lie.positions.slice(i + k, i + k + 3)
      out.positions.push(x, top - thick + y, z)
      const [nx, nz, ny] = lie.normals.slice(i + k, i + k + 3)
      out.normals.push(nx, ny, nz)
      const at = ((i + k) / 3) * 2
      out.uvs.push(lie.uvs[at], lie.uvs[at + 1])
    }
}

/** One part in its own frame, added to what is there. */
function shape(part: Part, out = new Triangles()): Triangles {
  if (part.kind === 'box') box(out, part)
  else if (part.kind === 'plate') plate(out, part)
  else if (part.kind === 'point') point(out, part)
  else if (part.kind === 'round') round(out, part)
  else if (part.kind === 'nose') nose(out, part)
  else if (part.kind === 'rail') rail(out, part)
  else if (part.kind === 'slab') slab(out, part)
  else if (part.kind === 'rim') rim(out, part)
  else if (part.kind === 'prism') prism(out, part)
  else flat(out, part)
  return out
}

const UP = new Vector3(0, 1, 0)
const ONE = new Vector3(1, 1, 1)
const placeOf = ({ x, y, z, yaw }: Place) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), ONE)

/** All of them in one geometry, in the stair's frame. */
function merged(parts: readonly Part[]): BufferGeometry {
  const all = new Triangles()
  const { positions, normals } = all
  const [p, euler, turn] = [new Vector3(), new Euler(), new Quaternion()]
  for (const part of parts) {
    // Each is put in its place where it lies in the whole: this runs at every step of a pull.
    const start = positions.length
    shape(part, all)
    if (part.kind === 'flat') continue
    const matrix = placeOf(part.at)
    turn.setFromEuler(euler.set(0, part.at.yaw, 0))
    for (let i = start; i < positions.length; i += 3) {
      p.fromArray(positions, i).applyMatrix4(matrix).toArray(positions, i)
      p.fromArray(normals, i).applyQuaternion(turn).toArray(normals, i)
    }
  }
  return all.geometry()
}

/** What a part's shape above lies in, in its own frame: its least corner and its greatest. */
function extent(part: Part): [Vec, Vec] {
  // A sloping piece between its lines, foot and head as heights along it; each end is cut up to `over` metres past its length.
  const sloping = (length: number, over: number, across: number, lines: readonly ((x: number) => number)[]): [Vec, Vec] => {
    const [x0, x1] = [-over, length + over]
    const ys = lines.flatMap((line) => [line(x0), line(x1)])
    return [[x0, Math.min(...ys), -across], [x1, Math.max(...ys), across]]
  }
  if (part.kind === 'flat') {
    const [xs, zs] = [part.outline.map((p) => p.x), part.outline.map((p) => p.z)]
    return [[Math.min(...xs), part.top - part.thick, Math.min(...zs)], [Math.max(...xs), part.top, Math.max(...zs)]]
  }
  if (part.kind === 'prism') {
    const [xs, ys] = [part.outline.map(([x]) => x), part.outline.map(([, y]) => y)]
    return [[Math.min(...xs), Math.min(...ys), -part.width / 2], [Math.max(...xs), Math.max(...ys), part.width / 2]]
  }
  if (part.kind === 'round') {
    const [r, h] = [part.radius, part.length / 2]
    return part.axis === 'up' ? [[-r, -h, -r], [r, h, r]] : [[-r, -r, -h], [r, r, h]]
  }
  if (part.kind === 'rail') {
    const { length, climb, skew, section } = part
    const w = section.width / 2
    return sloping(length, Math.max(...skew.map(Math.abs)) * w, w, [(x) => climb * x - section.height, (x) => climb * x])
  }
  if (part.kind === 'slab' || part.kind === 'rim') {
    const { length, foot, head, thick } = part
    const over = part.kind === 'slab' ? (Math.max(...part.skew.map(Math.abs)) * thick) / 2 : 0
    return sloping(length, over, thick / 2, [foot, head].map(([y0, y1]) => (x) => y0 + ((y1 - y0) * x) / length))
  }
  const [x, y, z] = part.size
  if (part.kind === 'box') return [[-x / 2, -y / 2, -z / 2], [x / 2, y / 2, z / 2]]
  if (part.kind === 'plate') return [[0, -y / 2, -z / 2], [x, y / 2, z / 2]]
  if (part.kind === 'point') return [[-x / 2, 0, -z / 2], [x / 2, y, z / 2]]
  return [[0, -y, -z / 2], [x, 0, z / 2]]
}

/** A box that all these parts lie in, with hardly any work: none of their shapes is made. */
export function partsBox(parts: readonly Part[]): Box3 {
  const all = new Box3()
  const one = new Box3()
  for (const part of parts) {
    const [least, most] = extent(part)
    one.set(new Vector3(...least), new Vector3(...most))
    if (part.kind !== 'flat') one.applyMatrix4(placeOf(part.at))
    // One with a number missing is not drawn (`sound`), and here would make the whole box none.
    if ([...one.min, ...one.max].every(Number.isFinite)) all.union(one)
  }
  // A pane's edges stand out by PROUD, and the shapes are kept in fewer digits than these numbers.
  return all.expandByScalar(2 * PROUD)
}

/** What two parts must share to be instances of one shape; null for one that is cut to its place. */
function shapeKey(part: Part): string | null {
  const text = (...values: number[]) => values.map((v) => v.toFixed(4)).join(',')
  if (part.kind === 'box' && part.thin) return `box:${text(...part.size, part.bevel ?? 0)}`
  if (part.kind === 'round') return `round:${part.axis}:${text(part.radius, part.length)}`
  if (part.kind === 'slab' && part.of === 'glass') return `pane:${text(part.length, ...part.foot, ...part.head, part.thick)}`
  return null
}

/** No number in it is none. */
function finite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object' || value === null) return true
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) if (!finite(value[i])) return false
    return true
  }
  for (const key in value) if (!finite(value[key as keyof typeof value])) return false
  return true
}

/** Whether a part has a size and no number in it is none: one that is not would make its whole mesh be hit by every ray. */
function sound(part: Part): boolean {
  const sizes = 'size' in part ? part.size : part.kind === 'round' ? [part.radius, part.length] : part.kind === 'prism' ? [part.width] : part.kind === 'flat' ? [part.thick] : [part.length]
  return finite(part) && Math.min(...sizes) > 0
}

/** The meshes these parts are drawn as. */
export function partMeshes(all: readonly Part[]): PartMesh[] {
  const parts = all.filter(sound)
  const same = new Map<string, Part[]>()
  const rest = new Map<string, Part[]>()
  const add = (to: Map<string, Part[]>, key: string, some: readonly Part[]) => to.set(key, [...(to.get(key) ?? []), ...some])
  const alone = (part: Part) => `${part.of}${part.thin ? ':thin' : ''}`
  for (const part of parts) {
    const key = shapeKey(part)
    if (key) add(same, `${part.of}:${key}`, [part])
    else add(rest, alone(part), [part])
  }
  const meshes: PartMesh[] = []
  for (const [key, group] of same) {
    const [first] = group
    // A pane is a unit of its own in the traced glass, so it is never merged with another. The wood always is: it has a few
    // equal caps at most, and where a pull made them a fourth one, they had to be drawn in a way that still wanted its shader.
    if (first.of === 'wood' || (group.length < INSTANCES && first.of !== 'glass')) {
      add(rest, alone(first), group)
      continue
    }
    const geometry = shape(first).geometry()
    const at = group.flatMap((part) => (part.kind === 'flat' ? [] : [placeOf(part.at)]))
    meshes.push({ key, of: first.of, thin: first.thin ?? false, geometry, at, ...(first.kind === 'slab' && first.of === 'glass' ? { pane: first.thick } : {}) })
  }
  for (const [key, group] of rest) meshes.push({ key, of: group[0].of, thin: group[0].thin ?? false, geometry: merged(group) })
  return meshes
}
