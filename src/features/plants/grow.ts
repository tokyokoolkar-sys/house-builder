// v52: grown plants (SPEC v52 rules 1-4). `grow` makes a plant in its natural size: limbs, and leaves each at its place
// on them. A broadleaf's limbs grow towards points of light scattered in its crown (space colonisation), thicken by what
// they carry, and bear their leaves on the last twigs. plantBody.ts stretches the limbs to a piece's size and draws the
// leaves on them there, so a leaf keeps its shape at any size.
// Everything here is + - * / and square roots, which every machine rounds alike. The built-in sine and powers are not,
// so `sine` and the powers (`** 0.875` as a chain of square roots) are made of these too: one odd bit could turn a branch.
// A plant's seed is all that is saved of it, so the order of the draws here is part of every house file (grow.test.ts).
import { randomTools, seededRandom, type Random } from '../../core/random'
import type { PlantShape } from '../../core/types'

/** what can be grown: the shapes a piece may have, and a hedge, which is its own kind */
export type PlantForm = PlantShape | 'hedge'

type Vec = [number, number, number]

/** A tapering limb: its points (x, y, z in a row) and its radius at each. `foot`: it starts on the ground. */
export interface Limb {
  at: number[]
  radius: number[]
  shade: number
  foot: boolean
}

/** how a leaf is drawn: a broad leaf, a spray of needles, a petal, a blade of grass, a palm's leaflet */
export const LEAF = 0
export const SPRAY = 1
export const PETAL = 2
export const BLADE = 3
export const LEAFLET = 4

/** One leaf is LEAF_SIZE numbers in a row: place, direction and normal (x, y, z each), then these. */
export const LEAF_SIZE = 15
export const LENGTH = 9
export const WIDTH = 10
export const SHADE = 11
export const WARMTH = 12
export const DROOP = 13
export const DRAWN_AS = 14

/** The dark inside of a clipped plant: an egg or a box, its centre `y` up. */
export interface Core {
  y: number
  rx: number
  ry: number
  rz: number
  box: boolean
}

export interface Grown {
  limbs: Limb[]
  leaves: Float32Array
  core: Core | null
}

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = (a: Vec): number => Math.sqrt(dot(a, a))
const scaled = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
const unit = (a: Vec): Vec => scaled(a, 1 / (length(a) || 1))
/** some direction square to `d` */
const aside = (d: Vec): Vec => unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))

const TURN = Math.PI * 2

/** The sine by its own sum (to about 1e-7), so two machines agree on a plant to the last limb. */
export function sine(angle: number): number {
  let x = angle - TURN * Math.floor(angle / TURN + 0.5)
  if (x > Math.PI / 2) x = Math.PI - x
  else if (x < -Math.PI / 2) x = -Math.PI - x
  const q = x * x
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - q / 110)))))
}
const cosine = (angle: number): number => sine(angle + Math.PI / 2)
/** the direction `angle` round a stem along `d` */
function around(d: Vec, angle: number): Vec {
  const u = aside(d)
  return add(scaled(u, cosine(angle)), cross(d, u), sine(angle))
}
const jitter = (r: Random, by: number): Vec => [r.range(-by, by), r.range(-by, by), r.range(-by, by)]

/** The leaves as they are put down. */
class Leaves {
  private readonly values: number[] = []
  constructor(private readonly r: Random) {}

  /** `out`: how near the plant's outside it is (0 deep within, 1 outside), `high`: how far up it (0..1) */
  put(as: number, p: Vec, d: Vec, n: Vec, long: number, wide: number, out: number, high: number, droop = 0, spread = 0.13): void {
    const shade = (0.5 + 0.42 * clamp01(out)) * (0.86 + 0.2 * clamp01(high)) * (1 + this.r.range(-spread, spread))
    this.values.push(p[0], p[1], p[2], d[0], d[1], d[2], n[0], n[1], n[2], long, wide, shade, this.r.range(-0.05, 0.07), droop, as)
  }

  done(): Float32Array {
    return new Float32Array(this.values)
  }
}
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const square = (v: number): number => v * v
/** v to the power 3/4, and to 7/8 */
const pow34 = (v: number): number => Math.sqrt(v) * Math.sqrt(Math.sqrt(v))
const pow78 = (v: number): number => (v > 0 ? v / Math.sqrt(Math.sqrt(Math.sqrt(v))) : 0)

/** What makes one broadleaf shape: metres in its natural size, `w` across and `h` high. */
interface Broadleaf {
  w: number
  h: number
  /** where its crown starts, a share of its height */
  base: number
  stems: number
  /** how far the stems lean from upright, and how much every limb turns up */
  lean: number
  rise: number
  /** how far a leaf hangs */
  droop: number
  /** points of light in the crown, and the length of one step of growth */
  light: number
  step: number
  /** where in the crown's unit ball there is light */
  inside: (x: number, y: number, z: number) => boolean
  /** how uneven its crown is (1 as a wild tree's) */
  lumpy: number
  /** a leaf's length and width, how many a twig bears, how far off it they stand */
  leaf: [number, number]
  leaves: number
  loose: number
  /** a last twig's radius, and the limbs that bear leaves: those carrying no more than this many twigs */
  twig: number
  bears: number
}

const TREE = { rise: 0.08, lumpy: 1, loose: 0.75, twig: 0.0062, bears: 4 }

const BROADLEAVES = {
  broad: { ...TREE, w: 4.4, h: 6, base: 0.24, stems: 1, lean: 0.07, droop: 0.12, light: 1500, step: 0.204, inside: (x, y, z) => y > -0.9 && Math.sqrt(x * x + z * z) < 1.02 - 0.28 * Math.max(0, y), leaf: [0.15, 0.105], leaves: 11 },
  spreading: { ...TREE, w: 6.6, h: 4.8, base: 0.42, stems: 1, lean: 0.14, rise: 0.02, droop: 0, light: 1150, step: 0.17, inside: (x, y, z) => y > 0.05 - 0.75 * (1 - Math.sqrt(x * x + z * z)), leaf: [0.13, 0.085], leaves: 9 },
  column: { ...TREE, w: 1.7, h: 7, base: 0.07, stems: 1, lean: 0.02, rise: 0.55, droop: -0.35, light: 1000, step: 0.16, lumpy: 0.5, inside: (x, y, z) => Math.sqrt(x * x + z * z) < 1.05 - Math.max(0, y) * Math.max(0, y) * 0.8, leaf: [0.12, 0.09], leaves: 11 },
  stems: { ...TREE, w: 3.4, h: 6.6, base: 0.3, stems: 3, lean: 0.06, droop: 0.4, light: 1050, step: 0.224, loose: 1.1, inside: () => true, leaf: [0.105, 0.08], leaves: 11 },
  loose: { ...TREE, w: 1.3, h: 1.2, base: 0.02, stems: 6, lean: 0.35, droop: 0.05, light: 620, step: 0.055, lumpy: 0.8, twig: 0.0018, bears: 6, inside: (_x, y) => y > -0.95, leaf: [0.075, 0.05], leaves: 6 },
} satisfies Record<string, Broadleaf>

/** the limbs of a broadleaf as points, each grown from the one at `parent` */
interface Skeleton {
  x: number[]
  y: number[]
  z: number[]
  d: Vec[]
  parent: number[]
}

/** as many steps as a crown is ever grown in, and points a skeleton ever has */
const STEPS_MOST = 90
const POINTS_MOST = 5200

function skeleton(o: Broadleaf, r: Random): Skeleton {
  const foot = o.h * o.base
  const [cy, ry, rx] = [(foot + o.h) / 2, (o.h - foot) / 2, o.w / 2]
  const wide = [r.range(0.88, 1.05), r.range(0.88, 1.05)]
  // Bumps and hollows, so no crown is a ball.
  const bumps = Array.from({ length: 10 }, () => ({ to: unit([r.range(-1, 1), r.range(-0.8, 1), r.range(-1, 1)]), by: r.range(-0.46, 0.2) * o.lumpy }))
  const reach = (d: Vec) => bumps.reduce((sum, { to, by }) => {
    const m = Math.max(0, dot(to, d))
    const cube = m * m * m
    return sum + by * cube * cube * m
  }, 1)
  const [lx, ly, lz]: number[][] = [[], [], []]
  while (lx.length < o.light) {
    const q = jitter(r, 1)
    const far = length(q)
    if (far > 1 || far < 0.25 || !o.inside(...q)) continue
    const k = reach(unit(q)) * 0.93
    lx.push(q[0] * rx * k * wide[0])
    ly.push(cy + q[1] * ry * Math.min(k, 1))
    lz.push(q[2] * rx * k * wide[1])
  }

  const s: Skeleton = { x: [], y: [], z: [], d: [], parent: [] }
  const children: number[] = []
  const point = (p: Vec, parent: number, d: Vec): number => {
    s.x.push(p[0])
    s.y.push(p[1])
    s.z.push(p[2])
    s.d.push(d)
    s.parent.push(parent)
    return children.push(0) - 1
  }
  for (let i = 0; i < o.stems; i++) {
    const a = (i / o.stems) * TURN + r.range(-0.5, 0.5)
    const out = o.stems > 1 ? 0.22 : 0
    let at: Vec = [cosine(a) * out * 0.35 * (o.h / 6.6), 0, sine(a) * out * 0.35 * (o.h / 6.6)]
    let d = unit([cosine(a) * out + r.range(-1, 1) * o.lean, 1, sine(a) * out + r.range(-1, 1) * o.lean])
    let last = point(at, -1, d)
    while (at[1] < foot + ry * 0.12) {
      d = unit(add(d, [r.range(-0.09, 0.09), 0.07, r.range(-0.09, 0.09)]))
      at = add(at, d, o.step)
      last = point(at, last, d)
    }
  }

  // Each point of light pulls on the limb nearest it, until a limb reaches it.
  const nearest = new Int32Array(o.light).fill(-1)
  const apart = new Float64Array(o.light).fill(Infinity)
  let waiting = Array.from({ length: o.light }, (_, i) => i)
  const reached = square(o.step * 1.5)
  for (let turn = 0, from = 0; turn < STEPS_MOST && s.x.length <= POINTS_MOST; turn++) {
    const count = s.x.length
    const pulls = new Map<number, Vec>()
    waiting = waiting.filter((i) => {
      const [x, y, z] = [lx[i], ly[i], lz[i]]
      let best = apart[i]
      for (let k = from; k < count; k++) {
        const [dx, dy, dz] = [s.x[k] - x, s.y[k] - y, s.z[k] - z]
        const far = dx * dx + dy * dy + dz * dz
        if (far >= best) continue
        best = far
        nearest[i] = k
      }
      apart[i] = best
      if (best < reached) return false
      const k = nearest[i]
      pulls.set(k, add(pulls.get(k) ?? [0, 0, 0], unit([x - s.x[k], y - s.y[k], z - s.z[k]])))
      return true
    })
    from = count
    if (pulls.size === 0) break
    for (const [k, pull] of pulls) {
      if (children[k] > 3) continue
      const d = unit(add(add(unit(pull), s.d[k], 0.45), [r.range(-0.18, 0.18), o.rise, r.range(-0.18, 0.18)]))
      point(add([s.x[k], s.y[k], s.z[k]], d, o.step), k, d)
      children[k] += 1
    }
  }
  return s
}

function broadleaf(o: Broadleaf, r: Random, leaves: Leaves): Limb[] {
  const s = skeleton(o, r)
  const count = s.x.length
  // A limb is as thick as what it carries: its twigs are counted from the tips down.
  const load = new Float64Array(count)
  const next: number[][] = Array.from({ length: count }, () => [])
  for (let i = count - 1; i >= 0; i--) {
    if (load[i] === 0) load[i] = 1
    const parent = s.parent[i]
    if (parent < 0) continue
    load[parent] += load[i]
    next[parent].push(i)
  }
  const flare = (y: number) => 1 + 0.55 * square(Math.max(0, 1 - y / (o.h * 0.06)))
  const thick = (i: number) => o.twig * 0.95 * Math.sqrt(load[i])
  const limbs: Limb[] = []
  const run = (first: number, from: number) => {
    const limb: Limb = { at: [], radius: [], shade: r.range(0.92, 1.05), foot: from < 0 }
    if (from >= 0) {
      limb.at.push(s.x[from], s.y[from], s.z[from])
      limb.radius.push(Math.min(thick(from), thick(first) * 1.25))
    }
    const side: [number, number][] = []
    for (let at: number | undefined = first; at !== undefined; ) {
      limb.at.push(s.x[at], s.y[at], s.z[at])
      limb.radius.push(thick(at) * (from < 0 ? flare(s.y[at]) : 1))
      const [main, ...others] = [...next[at]].sort((a, b) => load[b] - load[a] || a - b)
      for (const other of others) side.push([other, at])
      at = main
    }
    if (limb.radius.length > 1) limbs.push(limb)
    for (const [other, at] of side) run(other, at)
  }
  for (let i = 0; i < count; i++) if (s.parent[i] < 0) run(i, -1)

  const [foot, rx] = [o.h * o.base, o.w / 2]
  const [cy, ry] = [(foot + o.h) / 2, (o.h - foot) / 2]
  for (let i = 0; i < count; i++) {
    if (load[i] > o.bears || s.y[i] < foot * 0.8) continue
    const [at, d]: [Vec, Vec] = [[s.x[i], s.y[i], s.z[i]], s.d[i]]
    for (let k = 0; k < o.leaves; k++) {
      const off = around(d, k * 2.4 + r.range(-0.6, 0.6))
      const p = add(add(at, d, r.range(-0.6, 0.6) * o.step), off, r.range(0.1, 1) * o.step * o.loose)
      const from: Vec = [p[0] / rx, (p[1] - cy) / ry, p[2] / rx]
      const to = unit(add(add(off, d, 0.5), [r.range(-0.3, 0.3), r.range(-0.4, 0.3) - o.droop, r.range(-0.3, 0.3)]))
      // The normal is mostly the crown's own, so the whole shades as one round mass.
      const normal = unit(add(add(unit(from), off, 0.25), [r.range(-0.3, 0.3), 0.35 + r.range(-0.2, 0.3), r.range(-0.3, 0.3)]))
      const size = r.range(0.75, 1.25)
      leaves.put(LEAF, p, to, normal, o.leaf[0] * size, o.leaf[1] * size, (length(from) - 0.35) * 1.6, from[1] * 0.5 + 0.5, o.droop * 0.5)
    }
  }
  return limbs
}

/** A conifer: one leader, and whorls of limbs that sweep down and turn up at their tips, needles in flat sprays. */
function conifer(r: Random, leaves: Leaves): Limb[] {
  const [w, h, foot] = [3.2, 7, 0.55]
  const lean = [r.range(-0.01, 0.01), r.range(-0.01, 0.01)]
  const trunk = (y: number): Vec => [lean[0] * y, y, lean[1] * y]
  const limb = (points: Vec[], radius: (i: number) => number, onGround = false): Limb => ({ at: points.flat(), radius: points.map((_, i) => radius(i)), shade: r.range(0.92, 1.05), foot: onGround })
  const limbs = [limb(Array.from({ length: 9 }, (_, i) => trunk((h * 0.98 * i) / 8)), (i) => 0.02 * h * (1 - (0.98 * i) / 8) + 0.008, true)]
  for (let y = foot; y < h * 0.985; ) {
    const t = (y - foot) / (h - foot)
    const long = (w / 2) * pow78(1 - t) * r.range(0.86, 1.06) + 0.05
    const count = t > 0.85 ? 4 : 6 + Math.floor(r.range(0, 3))
    const start = r.range(0, TURN)
    for (let i = 0; i < count; i++) {
      const a = start + (i / count) * TURN + r.range(-0.2, 0.2)
      const l = long * r.range(0.8, 1.08)
      const sag = 0.34 * (1 - t) + 0.02
      const steps = Math.max(3, Math.round(l / 0.21))
      const y1 = y + r.range(-0.05, 0.05) * h * 0.5
      const out: Vec = [cosine(a), 0, sine(a)]
      const points = Array.from({ length: steps + 1 }, (_, j): Vec => {
        const q = j / steps
        return add([lean[0] * y1, Math.max(0.04, y1 + l * (0.12 * q - sag * 1.6 * q + sag * 1.25 * q * q)), lean[1] * y1], out, l * q)
      })
      limbs.push(limb(points, (j) => 0.004 + 0.011 * (1 - j / steps) * (l / 1.5)))
      const normal = unit([out[0] * 0.55, 0.85, out[2] * 0.55])
      for (let j = 1; j <= steps; j++) {
        const d = unit(sub(points[j], points[j - 1]))
        const s = unit(cross([0, 1, 0], d))
        const q = j / steps
        const spray = Math.min(0.42, l * 0.42) * (1.1 - q * 0.75)
        for (const e of [-1, 1]) {
          for (let m = 0; m < 2; m++) {
            const to = unit(add(add(scaled(d, r.range(0.55, 0.95)), s, e), [0, r.range(-0.6, 0.05), 0]))
            const p = add(points[j - 1], sub(points[j], points[j - 1]), m / 2 + r.range(0, 0.3))
            leaves.put(SPRAY, p, to, normal, spray * r.range(0.9, 1.3), 0.05 + spray * 0.22, q * 1.25 + 0.1, t, 0.22)
          }
        }
        if (j === steps) leaves.put(SPRAY, points[j], d, normal, 0.24, 0.07, 1.2, t, 0.1)
      }
    }
    y += h * (0.034 - 0.014 * t) * r.range(0.8, 1.15)
  }
  for (let i = 0; i < 6; i++) {
    const out: Vec = [cosine(i * 1.05), 0, sine(i * 1.05)]
    leaves.put(SPRAY, trunk(h * 0.95), unit([out[0] * 0.35, 1, out[2] * 0.35]), unit([out[0], 0.5, out[2]]), h * 0.05, 0.05, 1.2, 1)
  }
  return limbs
}

/** A palm: a leaning ringed trunk under arching fronds of narrow leaflets. */
function palm(r: Random, leaves: Leaves): Limb[] {
  const [w, h] = [4, 6]
  const top = h * 0.78
  const way = r.range(0, TURN)
  const bend = r.range(0.03, 0.1) * h
  const trunk: Limb = { at: [], radius: [], shade: 1, foot: true }
  for (let i = 0; i <= 26; i++) {
    const q = i / 26
    trunk.at.push(cosine(way) * bend * q * q, top * q, sine(way) * bend * q * q)
    trunk.radius.push(h * (0.024 - 0.008 * q + 0.014 * Math.max(0, 1 - q * 9)) * (i % 2 ? 1.07 : 0.96))
  }
  const limbs = [trunk]
  const head: Vec = [cosine(way) * bend, top, sine(way) * bend]
  const fronds = 15 + Math.floor(r.range(0, 5))
  const steps = 11
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.4 + r.range(-0.2, 0.2)
    const long = (w / 2) * r.range(1.02, 1.2)
    const up = 1.15 - (i / fronds) * 1.35
    const spine: Vec[] = [head]
    let d = unit([cosine(a), up, sine(a)])
    for (let j = 0; j < steps; j++) {
      d = unit(add(d, [0, -0.17 - 0.012 * j, 0]))
      spine.push(add(spine[j], d, long / steps))
    }
    limbs.push({ at: spine.flat(), radius: spine.map((_, j) => 0.016 * (1 - j / (steps + 1)) + 0.003), shade: 1, foot: false })
    for (let j = 1; j <= steps; j++) {
      const along = unit(sub(spine[j], spine[j - 1]))
      const s = unit(cross(along, [0, 1, 0]))
      const normal = unit(cross(s, along))
      const q = j / steps
      const leaflet = long * 0.3 * pow34(Math.max(0, sine(Math.PI * (0.12 + 0.8 * q))))
      for (const e of [-1, 1]) {
        for (let m = 0; m < 3; m++) {
          const p = add(spine[j - 1], sub(spine[j], spine[j - 1]), m / 3)
          leaves.put(LEAFLET, p, unit(add(add(scaled(along, 0.75), s, e), normal, 0.12)), unit(add(normal, s, e * 0.35)), leaflet * r.range(0.9, 1.08), 0.065, 0.45 + q * 0.7, up * 0.5 + 0.4, 0.32, 0.09)
        }
      }
    }
  }
  return limbs
}

/** One leaf of a clipped plant's skin, lying along it. */
function skinLeaf(r: Random, leaves: Leaves, p: Vec, normal: Vec, out: number, high: number): void {
  const to = unit(add(around(normal, r.range(0, TURN)), normal, r.range(0.25, 1.1)))
  const size = r.range(0.75, 1.25)
  leaves.put(LEAF, p, to, unit(add(normal, [r.range(-0.35, 0.35), r.range(-0.1, 0.45), r.range(-0.35, 0.35)])), 0.066 * size, 0.046 * size, out, high)
}

/** A shrub clipped round: a skin of small leaves over a dark core. */
function clipped(r: Random, leaves: Leaves): Core {
  const radius = 0.4
  for (let i = 0; i < 1900; i++) {
    const y = r.range(-0.9, 1)
    const a = r.range(0, TURN)
    const q = Math.sqrt(1 - y * y)
    const d: Vec = [cosine(a) * q, y, sine(a) * q]
    const k = r.range(0.84, 0.97)
    skinLeaf(r, leaves, [d[0] * radius * k, radius + d[1] * radius * k, d[2] * radius * k], d, (k - 0.8) * 6, y * 0.5 + 0.5)
  }
  return { y: radius, rx: radius * 0.86, ry: radius * 0.86, rz: radius * 0.86, box: false }
}

/** leaves on a hedge's skin, per m², and the most it ever has: a longer hedge has more leaves, not larger ones */
const HEDGE_LEAVES = 1150
export const HEDGE_LEAVES_MOST = 16000

/** A clipped hedge, grown at the size asked for: its four sides and its top. */
function hedge(r: Random, leaves: Leaves, w: number, d: number, h: number): Core {
  const inset = Math.min(0.05, w / 6, d / 6, h / 6)
  const faces: [area: number, normal: Vec][] = [[w * h, [0, 0, 1]], [w * h, [0, 0, -1]], [d * h, [1, 0, 0]], [d * h, [-1, 0, 0]], [w * d, [0, 1, 0]]]
  const all = faces.reduce((sum, [area]) => sum + area, 0)
  const count = Math.min(HEDGE_LEAVES_MOST, Math.max(200, Math.round(all * HEDGE_LEAVES)))
  for (let i = 0; i < count; i++) {
    let share = r.range(0, all)
    const [, n] = faces.find(([area]) => (share -= area) < 0) ?? faces[4]
    const [u, v, deep] = [r.range(-1, 1), r.range(0, 1), r.range(0, inset)]
    const p: Vec = [n[0] === 0 ? (u * w) / 2 : n[0] * (w / 2 - deep), n[1] === 0 ? v * h : h - deep, n[0] !== 0 ? (u * d) / 2 : n[2] !== 0 ? n[2] * (d / 2 - deep) : (r.range(-1, 1) * d) / 2]
    skinLeaf(r, leaves, p, n, 1.1 - (deep / inset) * 0.7, n[1] === 1 ? 1 : v * 0.8)
  }
  return { y: (h - inset) / 2, rx: w / 2 - inset, ry: (h - inset) / 2, rz: d / 2 - inset, box: true }
}

/** Round heads of small petals near a shrub's outside. */
function flowers(r: Random, leaves: Leaves, w: number, h: number): void {
  for (let i = 0; i < 26; i++) {
    const y = r.range(0.05, 0.95)
    const a = i * 2.4 + r.range(-0.3, 0.3)
    const q = Math.sqrt(1 - square(y * 0.8)) * w * 0.45
    const at: Vec = [cosine(a) * q, h * (0.42 + 0.5 * y), sine(a) * q]
    const size = r.range(0.05, 0.08)
    for (let k = 0; k < 34; k++) {
      const up = r.range(-0.4, 1)
      const b = r.range(0, TURN)
      const e = Math.sqrt(1 - up * up)
      const n: Vec = [cosine(b) * e, up, sine(b) * e]
      leaves.put(PETAL, add(at, n, size), unit(add(around(n, r.range(0, TURN)), n, 0.3)), n, size * 0.55, size * 0.5, 1.1, 0.7, 0, 0.09)
    }
  }
}

/** A clump of arching blades. */
function grass(r: Random, leaves: Leaves): void {
  const [w, h] = [1.1, 0.95]
  for (let i = 0; i < 420; i++) {
    const a = r.range(0, TURN)
    const q = pow34(r.range(0, 1))
    const [c, s] = [cosine(a), sine(a)]
    const lean = 0.15 + q * 0.95
    leaves.put(BLADE, [c * w * 0.09 * q, 0, s * w * 0.09 * q], unit([c * lean * 0.5, 1, s * lean * 0.5]), unit([c * 0.4, 1, s * 0.4]), h * r.range(0.7, 1.15), r.range(0.012, 0.022), 1, 0.7, lean, 0.17)
  }
}

/**
 * A plant in its natural size, on the ground round x = z = 0. A hedge is grown at `size`; every other form has one natural
 * size of its own and is stretched to a piece's (plantBody.ts).
 */
export function grow(form: PlantForm, seed: number, size: { w: number; d: number; h: number }): Grown {
  const r = randomTools(seededRandom(seed))
  const leaves = new Leaves(r)
  let limbs: Limb[] = []
  let core: Core | null = null
  if (form === 'conifer') limbs = conifer(r, leaves)
  else if (form === 'palm') limbs = palm(r, leaves)
  else if (form === 'clipped') core = clipped(r, leaves)
  else if (form === 'hedge') core = hedge(r, leaves, size.w, size.d, size.h)
  else if (form === 'grass') grass(r, leaves)
  else if (form === 'flowering') {
    limbs = broadleaf(BROADLEAVES.loose, r, leaves)
    flowers(r, leaves, BROADLEAVES.loose.w, BROADLEAVES.loose.h)
  } else limbs = broadleaf(BROADLEAVES[form], r, leaves)
  return { limbs, leaves: leaves.done(), core }
}
