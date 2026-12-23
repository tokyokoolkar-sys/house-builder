// v52: a grown plant at the size asked for (SPEC v52 rules 3-6, 12-14): what is drawn of it, the simple hull that clicks
// and bounced light meet in its place, and where its trunk stops a walker. No three.js here.
import {
  BLADE,
  DRAWN_AS,
  DROOP,
  grow,
  LEAF,
  LEAF_SIZE,
  LEAFLET,
  LENGTH,
  PETAL,
  SHADE,
  SPRAY,
  WARMTH,
  WIDTH,
  type Grown,
  type Limb,
  type PlantForm,
} from './grow'
import { NATURAL_SIZES } from './naturalSizes'

/** how much of a plant is drawn: every leaf with its outline, half of them larger and plainer, or a quarter */
export type PlantWeight = 'full' | 'half' | 'light'

export interface PlantSpec {
  form: PlantForm
  seed: number
  width: number
  depth: number
  height: number
  weight: PlantWeight
}

/** Triangles as the graphics card takes them: normals in signed and colours (linear) in unsigned bytes. */
export interface PlantMesh {
  position: Float32Array
  normal: Int8Array
  color: Uint8Array
  index: Uint32Array
}

/** what a stem takes of the plan, up to the height a walker meets it */
export interface StemBox {
  x0: number
  x1: number
  z0: number
  z1: number
}

export interface PlantBody {
  mesh: PlantMesh
  hull: PlantMesh
  stems: StemBox[]
}

type Rgb = readonly [number, number, number]

/** an sRGB hex as the linear colour the renderers work in */
export function linear(hex: string): Rgb {
  const part = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return [part(1), part(3), part(5)]
}
const times = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]

interface Look {
  green: Rgb
  bark: Rgb
}
const BARK = linear('#8d8172')
const LOOKS: Record<PlantForm, Look> = {
  broad: { green: linear('#929f6c'), bark: BARK },
  spreading: { green: linear('#99a56a'), bark: linear('#91846f') },
  column: { green: linear('#869464'), bark: BARK },
  stems: { green: linear('#a8b076'), bark: linear('#cdc6b8') },
  conifer: { green: linear('#82916c'), bark: linear('#80715f') },
  palm: { green: linear('#8f9d66'), bark: linear('#a39783') },
  loose: { green: linear('#8f9b70'), bark: BARK },
  flowering: { green: linear('#8f9b70'), bark: BARK },
  clipped: { green: linear('#86946a'), bark: BARK },
  hedge: { green: linear('#86946a'), bark: BARK },
  grass: { green: linear('#8b9464'), bark: BARK },
}
const PETALS = linear('#e6ddd0')
const GRASS_TIPS = linear('#cfc49a')

/** the share of the leaves each weight draws, and how much longer and wider they are for it */
const WEIGHTS: Record<PlantWeight, { share: number; grow: number; thinnest: number }> = {
  full: { share: 1, grow: 1, thinnest: 0 },
  half: { share: 0.5, grow: 1.4, thinnest: 0.007 },
  light: { share: 0.25, grow: 1.9, thinnest: 0.014 },
}

/**
 * The plant's vertices as they are drawn, each a place on a limb and what stands off it: the first is moved to fit the
 * box, the second is only made larger or smaller, so nothing drawn is ever squashed.
 */
class Drawing {
  count = 0
  /** how many of the vertices are the limbs', which are drawn first */
  wood = 0
  at = new Float32Array(3 * 4096)
  off = new Float32Array(3 * 4096)
  normal = new Int8Array(3 * 4096)
  color = new Uint8Array(3 * 4096)
  indices = 0
  index = new Uint32Array(3 * 8192)

  vertex(px: number, py: number, pz: number, ox: number, oy: number, oz: number, nx: number, ny: number, nz: number, c: Rgb, k = 1): number {
    const i = this.count * 3
    if (i === this.at.length) {
      this.at = longer(this.at, Float32Array)
      this.off = longer(this.off, Float32Array)
      this.normal = longer(this.normal, Int8Array)
      this.color = longer(this.color, Uint8Array)
    }
    this.at[i] = px
    this.at[i + 1] = py
    this.at[i + 2] = pz
    this.off[i] = ox
    this.off[i + 1] = oy
    this.off[i + 2] = oz
    this.normal[i] = Math.round(nx * 127)
    this.normal[i + 1] = Math.round(ny * 127)
    this.normal[i + 2] = Math.round(nz * 127)
    this.color[i] = Math.min(255, Math.round(c[0] * k * 255))
    this.color[i + 1] = Math.min(255, Math.round(c[1] * k * 255))
    this.color[i + 2] = Math.min(255, Math.round(c[2] * k * 255))
    return this.count++
  }

  triangle(a: number, b: number, c: number): void {
    if (this.indices + 3 > this.index.length) this.index = longer(this.index, Uint32Array)
    this.index[this.indices++] = a
    this.index[this.indices++] = b
    this.index[this.indices++] = c
  }

  /** a triangle seen from both sides, lit by the normals it is given from either */
  leaf(a: number, b: number, c: number): void {
    this.triangle(a, b, c)
    this.triangle(a, c, b)
  }
}

function longer<T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(from: T, Kind: new (length: number) => T): T {
  const to = new Kind(from.length * 2)
  to.set(from)
  return to
}

/** The mesh of what is drawn, its limbs moved by `s` and what stands off them made `k` times as large. */
function finish(d: Drawing, s: readonly [number, number, number], k: number): PlantMesh {
  const position = new Float32Array(d.count * 3)
  for (let i = 0; i < position.length; i += 3) {
    position[i] = d.at[i] * s[0] + d.off[i] * k
    // A leaf that hangs to the ground lies on it.
    position[i + 1] = Math.max(0, d.at[i + 1] * s[1] + d.off[i + 1] * k)
    position[i + 2] = d.at[i + 2] * s[2] + d.off[i + 2] * k
  }
  return { position, normal: d.normal.slice(0, d.count * 3), color: d.color.slice(0, d.count * 3), index: d.index.slice(0, d.indices) }
}

/** Where a tapering limb goes, `scale` a natural metre each way, from its first point to its last. */
function tube(d: Drawing, limb: Limb, scale: readonly [number, number, number], sides: number, color: Rgb, every = 1, upTo = Infinity): void {
  const last = limb.radius.length - 1
  const kept: number[] = []
  for (let i = 0; i <= last; i++) {
    if (limb.at[i * 3 + 1] > upTo && kept.length > 1) break
    if (i % every === 0 || i === last) kept.push(i)
  }
  if (kept.length < 2) return
  const p = kept.map((i) => [limb.at[i * 3] * scale[0], limb.at[i * 3 + 1] * scale[1], limb.at[i * 3 + 2] * scale[2]])
  let [ux, uy, uz] = [0, 0, 0]
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]]
    let [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
    dx /= far
    dy /= far
    dz /= far
    // The ring's first corner is carried on from the last ring, so the limb is not twisted.
    if (i === 0) [ux, uy, uz] = Math.abs(dy) > 0.9 ? [0, dz, -dy] : [-dz, 0, dx]
    else {
      const along = ux * dx + uy * dy + uz * dz
      ux -= dx * along
      uy -= dy * along
      uz -= dz * along
    }
    const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
    ux /= l
    uy /= l
    uz /= l
    const [vx, vy, vz] = [dy * uz - dz * uy, dz * ux - dx * uz, dx * uy - dy * ux]
    const r = limb.radius[kept[i]]
    for (let k = 0; k < sides; k++) {
      const angle = (k / sides) * Math.PI * 2
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      const [nx, ny, nz] = [ux * c + vx * s, uy * c + vy * s, uz * c + vz * s]
      const at = d.vertex(p[i][0], p[i][1], p[i][2], nx * r, ny * r, nz * r, nx, ny, nz, color)
      if (i === 0) continue
      const next = k === sides - 1 ? at - sides + 1 : at + 1
      d.triangle(at - sides, next, at)
      d.triangle(at - sides, next - sides, next)
    }
  }
}

/** how many sides a limb this thick is drawn with */
function sidesOf(radius: number, weight: PlantWeight): number {
  if (weight === 'full') return radius > 0.05 ? 8 : radius > 0.018 ? 5 : 3
  return radius > 0.05 ? 6 : radius > 0.02 ? 4 : 3
}

/** One leaf of the row `v`, drawn as what it is; a broad one with its outline when it is `outlined`. */
function drawLeaf(d: Drawing, v: Float32Array, i: number, scale: readonly [number, number, number], look: Look, weight: PlantWeight, outlined: boolean): void {
  const [px, py, pz] = [v[i] * scale[0], v[i + 1] * scale[1], v[i + 2] * scale[2]]
  const [dx, dy, dz, nx, ny, nz] = [v[i + 3], v[i + 4], v[i + 5], v[i + 6], v[i + 7], v[i + 8]]
  const kind = v[i + DRAWN_AS]
  const { grow: larger, share } = WEIGHTS[weight]
  // Narrow leaves only get wider for the ones left out; longer ones would reach past where the plant ends.
  const narrow = kind === SPRAY || kind === BLADE || kind === LEAFLET
  const long = v[i + LENGTH] * (narrow ? 1 : larger)
  const wide = v[i + WIDTH] * (narrow ? 0.4 + 0.6 / share : larger)
  const droop = v[i + DROOP]
  const [k, warm] = [v[i + SHADE], v[i + WARMTH]]
  const base = kind === PETAL ? PETALS : look.green
  const c: Rgb = kind === PETAL ? times(base, 0.82 + (k - 0.75) * 0.6) : [base[0] * k * (1 + warm), base[1] * k, base[2] * k * (1 - warm)]
  // Across the leaf, and up from it.
  let [sx, sy, sz] = [dy * nz - dz * ny, dz * nx - dx * nz, dx * ny - dy * nx]
  const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1
  sx /= l
  sy /= l
  sz /= l
  const [ux, uy, uz] = [sy * dz - sz * dy, sz * dx - sx * dz, sx * dy - sy * dx]
  /** a corner `along` the leaf's length, `down` of its droop, `across` and `up` metres */
  const corner = (along: number, down: number, across: number, up: number, shade = 1) =>
    d.vertex(px, py, pz, dx * along + sx * across + ux * up, dy * along + sy * across + uy * up - down * droop * long, dz * along + sz * across + uz * up, nx, ny, nz, c, shade)

  if (kind === BLADE) {
    // A blade of grass is a limb of its own: it is stretched with the clump, and only its width is a leaf's.
    const parts = weight === 'full' ? 5 : 3
    let [x, y, z] = [v[i], v[i + 1], v[i + 2]]
    let [ax, ay, az] = [dx, dy, dz]
    const flat = Math.sqrt(sx * sx + sz * sz) || 1
    for (let j = 0; j <= parts; j++) {
      const q = j / parts
      const half = (wide / 2) * (1 - q) + 0.001
      const shade = k * 1.06 * (0.55 + 0.5 * q)
      const tint: Rgb = [0, 1, 2].map((n) => (look.green[n] + (GRASS_TIPS[n] - look.green[n]) * q) * shade) as unknown as Rgb
      const a = d.vertex(x * scale[0], y * scale[1], z * scale[2], (-sx / flat) * half, 0, (-sz / flat) * half, nx, ny, nz, tint)
      d.vertex(x * scale[0], y * scale[1], z * scale[2], (sx / flat) * half, 0, (sz / flat) * half, nx, ny, nz, tint)
      if (j > 0) {
        d.leaf(a - 2, a - 1, a + 1)
        d.leaf(a - 2, a + 1, a)
      }
      x += (ax * long) / parts
      y += (ay * long) / parts
      z += (az * long) / parts
      const bend = 5 / parts
      ax += dx * 0.44 * bend
      ay -= (0.2 * droop + 0.02 * j * bend) * bend
      az += dz * 0.44 * bend
      const m = Math.sqrt(ax * ax + ay * ay + az * az)
      ax /= m
      ay /= m
      az /= m
    }
    return
  }
  if (kind === SPRAY) {
    // Teeth down both sides of a spine that droops.
    const teeth = weight === 'full' ? 3 : 2
    for (let j = 0; j < teeth; j++) {
      const [q0, q1, q2] = [j / teeth, Math.min(1, (j + 0.8) / teeth), (j + 0.62) / teeth]
      const out = wide * (1 - (0.72 * j) / teeth)
      const shade = 0.86 + (0.3 * j) / teeth
      const uneven = 0.12 * ((warm * 50 + j) % 1)
      const a = corner(q0 * long, q0 * q0, 0, 0, shade)
      const b = corner(q1 * long, q1 * q1, 0, 0, shade)
      d.leaf(a, b, corner((q2 + 0.16) * long, q2 * q2, -out * (0.95 + uneven), 0, shade))
      d.leaf(a, b, corner((q2 + 0.16) * long, q2 * q2, out * (0.95 - uneven), 0, shade))
    }
    const half = 0.012 * (weight === 'full' ? 1 : 1.8)
    d.leaf(corner(0.8 * long, 0.64, half, 0, 1.2), corner(0.8 * long, 0.64, -half, 0, 1.2), corner(1.12 * long, 1.25, 0, 0, 1.2))
    return
  }
  const foot = corner(0, 0, 0, 0)
  if (kind === LEAF && outlined) {
    // A leaf's outline: widest a third of the way up, drawn in to its tip, folded down its middle.
    const a = corner(0.3 * long, 0.15, 0.5 * wide, 0.125 * wide)
    const b = corner(0.68 * long, 0.55, 0.34 * wide, 0.085 * wide)
    const tip = corner(long, 1, 0, 0)
    const e = corner(0.68 * long, 0.55, -0.34 * wide, 0.085 * wide, 0.88)
    const f = corner(0.3 * long, 0.15, -0.5 * wide, 0.125 * wide, 0.88)
    d.leaf(foot, a, b)
    d.leaf(foot, b, tip)
    d.leaf(foot, tip, e)
    d.leaf(foot, e, f)
    return
  }
  const right = corner(0.45 * long, 0.3, 0.5 * wide, 0.12 * wide)
  const tip = corner(long, 1, 0, 0)
  const left = corner(0.45 * long, 0.3, -0.5 * wide, 0.12 * wide)
  d.leaf(foot, right, tip)
  d.leaf(foot, tip, left)
}

/** The inside of a clipped plant in one colour: a box (open below), or an egg. */
function drawCore(d: Drawing, core: NonNullable<Grown['core']>, scale: readonly [number, number, number], c: Rgb): void {
  const [cy, rx, ry, rz] = [core.y * scale[1], core.rx * scale[0], core.ry * scale[1], core.rz * scale[2]]
  if (core.box) {
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      const [tx, tz] = nx === 0 ? [1, 0] : [0, 1]
      const [bx, by, bz] = [ny * tz, nz * tx - nx * tz, -ny * tx]
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
        d.vertex((nx + tx * u + bx * v) * rx, cy + (ny + by * v) * ry, (nz + tz * u + bz * v) * rz, 0, 0, 0, nx, ny, nz, c),
      )
      d.triangle(corners[0], corners[1], corners[2])
      d.triangle(corners[0], corners[2], corners[3])
    }
    return
  }
  sphere((x, y, z) => d.vertex(x * rx, cy + y * ry, z * rz, 0, 0, 0, x, y, z, c), (a, b, e) => d.triangle(a, b, e), 6, 10)
}

/** A plain box standing on the ground, `width` × `depth` × `height`. */
export function drawBox(width: number, depth: number, height: number, color: Rgb): PlantMesh {
  const d = new Drawing()
  drawCore(d, { y: height / 2, rx: width / 2, ry: height / 2, rz: depth / 2, box: true }, [1, 1, 1], color)
  return finish(d, [1, 1, 1], 1)
}

/** A ball's corners and triangles (from outside), `rows` high and `round` about. */
function sphere(vertex: (x: number, y: number, z: number) => number, triangle: (a: number, b: number, c: number) => void, rows: number, round: number): void {
  const top = vertex(0, 1, 0)
  const rings: number[][] = []
  for (let i = 1; i < rows; i++) {
    const [y, q] = [Math.cos((i / rows) * Math.PI), Math.sin((i / rows) * Math.PI)]
    rings.push(Array.from({ length: round }, (_, k) => vertex(Math.cos((k / round) * Math.PI * 2) * q, y, Math.sin((k / round) * Math.PI * 2) * q)))
  }
  const bottom = vertex(0, -1, 0)
  for (let k = 0; k < round; k++) {
    const n = (k + 1) % round
    triangle(top, rings[0][n], rings[0][k])
    for (let i = 1; i < rings.length; i++) {
      triangle(rings[i - 1][k], rings[i][n], rings[i][k])
      triangle(rings[i - 1][k], rings[i - 1][n], rings[i][n])
    }
    triangle(bottom, rings[rings.length - 1][k], rings[rings.length - 1][n])
  }
}

/** the golden ratio's fraction: taking every leaf whose multiple of it falls under a share spreads the leaves left out */
const GOLDEN = 0.6180339887498949

function draw(grown: Grown, scale: readonly [number, number, number], look: Look, form: PlantForm, weight: PlantWeight): Drawing {
  const d = new Drawing()
  const { share, thinnest } = WEIGHTS[weight]
  for (const limb of grown.limbs) {
    const thick = limb.radius[0]
    if (thick < thinnest * (form === 'loose' || form === 'flowering' ? 0.3 : 1)) continue
    const frond = form === 'palm' && !limb.foot
    tube(d, limb, scale, sidesOf(thick, weight), times(frond ? look.green : look.bark, frond ? 0.8 : limb.shade), weight === 'full' || limb.foot ? 1 : 2)
  }
  d.wood = d.count
  // The small leaves of a clipped plant are too many and too close for outlines.
  const outlined = weight === 'full' && !grown.core
  if (grown.core) drawCore(d, grown.core, scale, times(look.green, 0.5))
  for (let i = 0, n = 0; i < grown.leaves.length; i += LEAF_SIZE, n++) if ((n * GOLDEN) % 1 < share) drawLeaf(d, grown.leaves, i, scale, look, weight, outlined)
  return d
}

/**
 * How far to move the limbs so everything drawn lies in the box and reaches its sides and its top: per axis the largest
 * factor that keeps every vertex in, once what stands off the limbs is `k` times as large.
 */
function fit(d: Drawing, half: readonly [number, number, number], k: number): [number, number, number] {
  const s: [number, number, number] = [Infinity, Infinity, Infinity]
  for (let i = 0; i < d.count * 3; i++) {
    const axis = i % 3
    const [at, off] = [d.at[i], d.off[i] * k]
    if (at > 1e-6) s[axis] = Math.min(s[axis], (half[axis] - off) / at)
    else if (at < -1e-6 && axis !== 1) s[axis] = Math.min(s[axis], (half[axis] + off) / -at)
  }
  return s.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 1)) as [number, number, number]
}

/** the most of a half side anything may stand off its limb, so a sliver of a box still holds its plant */
const OFF_MOST = 0.45

/** A walker is stopped by a stem up to this high, and no higher than where the crown starts. */
const WALKER_HEIGHT = 1.9

/** rows and corners round of the hull's crown */
const [HULL_ROWS, HULL_ROUND] = [6, 8]

/**
 * The hull: the crown's own outline in a few dozen corners, each as far out as the leaves about it, and its stems and
 * thicker limbs below. `foot`: where the crown starts.
 */
function hullOf(grown: Grown, mesh: PlantMesh, wood: number, look: Look, s: readonly [number, number, number], k: number, form: PlantForm, box: readonly [number, number, number]): { hull: PlantMesh; foot: number } {
  const d = new Drawing()
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  const p = mesh.position
  for (let i = wood * 3; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p[i])
    hi[i % 3] = Math.max(hi[i % 3], p[i])
  }
  const middle = lo.map((v, i) => (v + hi[i]) / 2)
  const half = lo.map((v, i) => Math.max((hi[i] - v) / 2, 1e-3))
  const green = times(look.green, 0.72)
  if (form === 'hedge') {
    return { hull: drawBox(box[0], box[2], box[1], green), foot: 0 }
  }
  const towards: [number, number, number][] = []
  const corners: [number, number, number][] = []
  sphere((x, y, z) => corners.push([x, y, z]) - 1, () => {}, HULL_ROWS, HULL_ROUND)
  const reach = new Float64Array(corners.length)
  // Every third vertex is enough to know how far the leaves go.
  for (let i = wood * 3; i < p.length; i += 9) {
    const [x, y, z] = [(p[i] - middle[0]) / half[0], (p[i + 1] - middle[1]) / half[1], (p[i + 2] - middle[2]) / half[2]]
    const far = Math.sqrt(x * x + y * y + z * z)
    if (far < 0.05) continue
    for (let c = 0; c < corners.length; c++) {
      const near = (corners[c][0] * x + corners[c][1] * y + corners[c][2] * z) / far
      if (near > 0.88) reach[c] = Math.max(reach[c], far * near)
    }
  }
  corners.forEach((c, i) => {
    const r = Math.max(0.12, reach[i])
    towards.push(c.map((v, axis) => middle[axis] + Math.max(-1, Math.min(1, v * r)) * half[axis]) as [number, number, number])
  })
  // Stretched to reach as far as the leaves do each way: a shape widest at its top (a grass) is cut short by the outline.
  for (const axis of [0, 1, 2]) {
    const [from, to] = [Math.min(...towards.map((q) => q[axis])), Math.max(...towards.map((q) => q[axis]))]
    for (const q of towards) q[axis] = lo[axis] + ((q[axis] - from) / (to - from || 1)) * (hi[axis] - lo[axis])
  }
  const at = (x: number, y: number, z: number, i: number) => d.vertex(towards[i][0], towards[i][1], towards[i][2], 0, 0, 0, x, y, z, green)
  let next = 0
  sphere((x, y, z) => at(x, y, z, next++), (a, b, c) => d.triangle(a, b, c), HULL_ROWS, HULL_ROUND)
  const foot = Math.max(0, Math.min(...towards.map((q) => q[1])))
  const trunk = Math.max(0, ...grown.limbs.filter((l) => l.foot).map((l) => l.radius[0]))
  if (foot > 0.02 * box[1]) {
    for (const limb of grown.limbs) {
      if (!limb.foot && limb.radius[0] < trunk * 0.3) continue
      tube(d, { ...limb, radius: limb.radius.map((r) => r * k) }, s, limb.foot ? 6 : 4, look.bark, limb.radius.length > 6 ? 3 : 1, (middle[1] * 1.1) / s[1])
    }
  }
  const hull = finish(d, [1, 1, 1], 1)
  for (let i = 0; i < hull.position.length; i++) {
    const axis = i % 3
    hull.position[i] = axis === 1 ? Math.min(box[1], hull.position[i]) : Math.max(-box[axis] / 2, Math.min(box[axis] / 2, hull.position[i]))
  }
  return { hull, foot }
}

/** What each stem takes of the plan, as drawn, from the ground to `top`. */
function stemsOf(grown: Grown, s: readonly [number, number, number], k: number, top: number): StemBox[] {
  return grown.limbs
    .filter((limb) => limb.foot)
    .map((limb) => {
      const box: StemBox = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
      limb.radius.forEach((radius, i) => {
        if (i > 0 && limb.at[i * 3 - 2] * s[1] > top) return
        const [x, z, r] = [limb.at[i * 3] * s[0], limb.at[i * 3 + 2] * s[2], radius * k]
        box.x0 = Math.min(box.x0, x - r)
        box.x1 = Math.max(box.x1, x + r)
        box.z0 = Math.min(box.z0, z - r)
        box.z1 = Math.max(box.z1, z + r)
      })
      return box
    })
}

/** the plants last grown, in their natural size: a resize stretches the same limbs, and never grows them again */
const grownPlants = new Map<string, Grown>()
const GROWN_MOST = 48

function grownPlant({ form, seed, width, depth, height }: PlantSpec): Grown {
  const key = form === 'hedge' ? `${form} ${seed} ${width} ${depth} ${height}` : `${form} ${seed}`
  const known = grownPlants.get(key)
  if (known) grownPlants.delete(key)
  const grown = known ?? grow(form, seed, { w: width, d: depth, h: height })
  grownPlants.set(key, grown)
  if (grownPlants.size > GROWN_MOST) grownPlants.delete(grownPlants.keys().next().value!)
  return grown
}

/** The plant `spec` asks for, standing at x = z = 0 on the ground, inside its width, height and depth. */
export function plantBody(spec: PlantSpec): PlantBody {
  const { form, width, depth, height, weight } = spec
  const grown = grownPlant(spec)
  const look = LOOKS[form]
  const [across, high] = NATURAL_SIZES[form]
  const scale: [number, number, number] = form === 'hedge' ? [1, 1, 1] : [width / across, height / high, depth / across]
  const d = draw(grown, scale, look, form, weight)
  let most = 0
  for (let i = 0; i < d.count * 3; i++) most = Math.max(most, Math.abs(d.off[i]))
  const half: [number, number, number] = [width / 2, height, depth / 2]
  const k = Math.min(Math.cbrt(scale[0] * scale[1] * scale[2]), (OFF_MOST * Math.min(...half)) / (most || 1))
  const moved = fit(d, half, k)
  const mesh = finish(d, moved, k)
  const s: [number, number, number] = [scale[0] * moved[0], scale[1] * moved[1], scale[2] * moved[2]]
  const { hull, foot } = hullOf(grown, mesh, d.wood, look, s, k, form, [width, height, depth])
  return { mesh, hull, stems: stemsOf(grown, s, k, Math.min(foot, WALKER_HEIGHT)) }
}
