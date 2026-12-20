// v46 (SPEC v46 rules 18-20): an outline's corners rounded, each with one circular arc. Plan geometry only: which
// corners stay square and what must stay covered come from the caller (roundness.ts reads them from the house).
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'

/** a point where the outline turns this much or more is a corner; arcs are sampled at most 3° a step, so never theirs */
export const CORNER_TURN = (12 * Math.PI) / 180
/** the rounded corners' arcs are sampled at most this much a step, as every other arc (walls/arc.ts) */
const ARC_STEP = (3 * Math.PI) / 180
/** a corner that turns back on itself further than this (a spike) has no side to round towards: it stays */
const MAX_TURN = (179 * Math.PI) / 180
/** a corner's arc shorter than this along each run (a tenth of a millimetre) is none */
const NO_ARC = 1e-4
/** points closer than this are one */
const SAME = 1e-9
/** halvings when a corner's arc is cut back to what it may take: the largest arc that fits, to under a micrometre */
const HALVINGS = 24

export interface RoundOptions {
  /** rule 19: the corners that stay square (a floor's corner against a wall on its level) */
  square?: (p: Vec2) => boolean
  /**
   * rule 19: rings (the walls' footprints under a flat roof, or below an upper floor) every point of which stays inside:
   * a corner that turns the way the outline winds rounds only as far as none of them is left outside
   */
  inside?: readonly (readonly Vec2[])[]
  /** v46 phase D: the ring is a hole, its solid outside it: a corner rounds floor away where it turns against the ring's winding */
  solidOutside?: boolean
  /** v46 phase D: the other rings of the same shape (its other pieces and holes): an arc may neither cut one off nor run into it */
  others?: readonly (readonly Vec2[])[]
}

/** One corner as rounded (roundCornersDetail). */
export interface RoundedArc {
  /** the corner's index in the ring given */
  index: number
  /** the corner point */
  at: Vec2
  /** the ring's own path round the corner, from where the arc starts to where it ends (the corner among it) */
  path: Vec2[]
  /** the arc, from the start of `path` to its end */
  arc: Vec2[]
  /** true when the arc adds floor (a corner turning against the solid side), false when it rounds floor away */
  adds: boolean
}

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const len = (v: Vec2) => Math.hypot(v.x, v.z)
const unit = (v: Vec2): Vec2 => {
  const l = len(v) || 1
  return { x: v.x / l, z: v.z / l }
}
const cross = (a: Vec2, b: Vec2) => a.x * b.z - a.z * b.x
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z
const along = (p: Vec2, d: Vec2, s: number): Vec2 => ({ x: p.x + d.x * s, z: p.z + d.z * s })

/** The ring without points on top of the one before (the last one against the first included). */
function cleaned(ring: readonly Vec2[]): readonly Vec2[] {
  const out: Vec2[] = []
  for (const p of ring) if (!out.length || len(sub(p, out[out.length - 1])) > SAME) out.push(p)
  while (out.length > 1 && len(sub(out[0], out[out.length - 1])) <= SAME) out.pop()
  return out.length === ring.length ? ring : out
}

interface Walked {
  p: Vec2
  /** the direction of travel round the ring there (forward, whichever way it was walked) */
  d: Vec2
}

/** The point `s` along the ring from point i, walking forward (+1) or back (-1), and the ring's forward heading there. */
function walk(c: readonly Vec2[], i: number, s: number, way: 1 | -1): Walked | null {
  const n = c.length
  let k = i
  let left = s
  for (let guard = 0; guard < n; guard++) {
    const j = (k + way + n) % n
    const seg = len(sub(c[j], c[k]))
    // A run's length summed one way can come out a rounding error longer than walked here: that end is still this segment's.
    if (left <= seg + 1e-9) {
      const f = seg > 0 ? Math.min(1, left / seg) : 0
      const p = { x: c[k].x + (c[j].x - c[k].x) * f, z: c[k].z + (c[j].z - c[k].z) * f }
      return { p, d: unit(way > 0 ? sub(c[j], c[k]) : sub(c[k], c[j])) }
    }
    left -= seg
    k = j
  }
  return null
}

/**
 * The arc that rounds a corner from A to B, tangent to the ring's heading at both: one circular arc where the two runs
 * are straight; where one is curved, the shorter tangent length is taken and the longer run meets the arc along its own
 * tangent. The arc is sampled by angle, at most ARC_STEP a step. Both ends included.
 */
function fillet(corner: Vec2, A: Walked, B: Walked, t: number): Vec2[] {
  const phi = Math.atan2(cross(A.d, B.d), dot(A.d, B.d))
  if (Math.abs(phi) < 1e-9) return [A.p, B.p]
  // Where the two tangent lines meet: the corner itself when both runs are straight.
  let C = corner
  const den = cross(A.d, B.d)
  if (Math.abs(den) > 1e-12) {
    const s = cross(sub(B.p, A.p), B.d) / den
    const X = along(A.p, A.d, s)
    if (len(sub(X, corner)) < 2 * t) C = X
  }
  const s = Math.min(len(sub(C, A.p)), len(sub(C, B.p)))
  const a = along(C, A.d, -s)
  const b = along(C, B.d, s)
  const radius = s / Math.tan(Math.abs(phi) / 2)
  // The centre lies on the side the corner turns to: the left of the heading for a positive turn.
  const sign = Math.sign(phi)
  const centre = { x: a.x - A.d.z * radius * sign, z: a.z + A.d.x * radius * sign }
  const start = Math.atan2(a.z - centre.z, a.x - centre.x)
  const steps = Math.max(1, Math.ceil(Math.abs(phi) / ARC_STEP - 1e-9))
  const arc: Vec2[] = []
  for (let k = 1; k < steps; k++) {
    const angle = start + (phi * k) / steps
    arc.push({ x: centre.x + radius * Math.cos(angle), z: centre.z + radius * Math.sin(angle) })
  }
  const head = len(sub(a, A.p)) > SAME ? [A.p, a] : [A.p]
  const tail = len(sub(b, B.p)) > SAME ? [b, B.p] : [B.p]
  return [...head, ...arc, ...tail]
}

/** An edge of a ring the arcs must leave whole. */
type Edge = readonly [Vec2, Vec2]

/** The rings' edges that come within `reach` of p: all a corner's arcs can meet. */
function edgesNear(rings: readonly (readonly Vec2[])[], p: Vec2, reach: number): Edge[] {
  const out: Edge[] = []
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      if (Math.max(a.x, b.x) < p.x - reach || Math.min(a.x, b.x) > p.x + reach || Math.max(a.z, b.z) < p.z - reach || Math.min(a.z, b.z) > p.z + reach) continue
      out.push([a, b])
    }
  }
  return out
}

/**
 * True when the piece between the ring's own path A..B round the corner and the fillet holds nothing of what must stay:
 * no point of `edges` in it (or on the path there but not on the arc), no edge running into it across the arc or the
 * path, and no ring of `solids` holding a point of the path (the corner among them) inside it.
 */
function leavesCovered(path: readonly Vec2[], arc: readonly Vec2[], edges: readonly Edge[], solids: readonly (readonly Vec2[])[]): boolean {
  const cap = [...path, ...arc.slice(1, -1).reverse()]
  const xs = cap.map((p) => p.x)
  const zs = cap.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs) - 1e-7, Math.max(...xs) + 1e-7, Math.min(...zs) - 1e-7, Math.max(...zs) + 1e-7]
  const onPath = (p: Vec2) => path.some((a, i) => i < path.length - 1 && offSegment(p, a, path[i + 1]) <= 1e-7)
  const onArc = (p: Vec2) => arc.some((a, i) => i < arc.length - 1 && offSegment(p, a, arc[i + 1]) <= 1e-7)
  const cutOff = (p: Vec2) => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1 && !onArc(p) && (pointInPolygon(p, cap) || onPath(p))
  for (const [p, q] of edges) {
    if (Math.max(p.x, q.x) < x0 || Math.min(p.x, q.x) > x1 || Math.max(p.z, q.z) < z0 || Math.min(p.z, q.z) > z1) continue
    // A point in the piece cut off, or on the ring's own path there but not on the arc that now bounds it.
    if (cutOff(p) || cutOff(q)) return false
    // An edge crossing the arc or the path runs into the piece.
    for (let k = 0; k < arc.length - 1; k++) if (properlyCross(p, q, arc[k], arc[k + 1])) return false
    for (let k = 0; k < path.length - 1; k++) if (properlyCross(p, q, path[k], path[k + 1])) return false
  }
  // A ring round the corner itself (no point of it in the piece, none of its edges across it) is cut all the same.
  const inner = path.slice(1, -1)
  for (const ring of solids) if (inner.some((p) => pointInPolygon(p, ring) && offEdges(p, ring) > 1e-7)) return false
  return true
}

/** distance from p to the ring's edges */
const offEdges = (p: Vec2, ring: readonly Vec2[]) => ring.reduce((best, a, i) => Math.min(best, offSegment(p, a, ring[(i + 1) % ring.length])), Infinity)

/** distance from p to the segment a-b */
function offSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const f = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0
  return len(sub(p, along(a, ab, f)))
}

/** The segments cross at a point inside both (not merely touch at an end). */
function properlyCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const s1 = cross(sub(b, a), sub(c, a))
  const s2 = cross(sub(b, a), sub(d, a))
  const s3 = cross(sub(d, c), sub(a, c))
  const s4 = cross(sub(d, c), sub(b, c))
  return s1 * s2 < -1e-18 && s3 * s4 < -1e-18
}

/** The ring's own points from A back round the corner (point i) to B: the piece's side along the ring. */
function pathRound(c: readonly Vec2[], i: number, A: Vec2, B: Vec2, t: number, cum: readonly number[], perimeter: number): Vec2[] {
  const n = c.length
  const back: Vec2[] = []
  for (let g = 1; g < n; g++) {
    const j = (i - g + n) % n
    const d = (cum[i] - cum[j] + perimeter) % perimeter
    if (d >= t - 1e-12) break
    back.unshift(c[j])
  }
  const fwd: Vec2[] = []
  for (let g = 1; g < n; g++) {
    const j = (i + g) % n
    const d = (cum[j] - cum[i] + perimeter) % perimeter
    if (d >= t - 1e-12) break
    fwd.push(c[j])
  }
  return [A, ...back, c[i], ...fwd, B]
}

/**
 * The ring with its corners rounded (SPEC v46 rule 18). A corner is a point where the ring turns CORNER_TURN or more;
 * corner i wants one arc of radius `radius(i)` (or `radius`), as long along each run as r·tan(turn/2). Rule 19 first:
 * a `square` corner wants none, and one that turns the way the ring winds wants no more than leaves every point of
 * `inside` covered (its largest arc that does). Then where two corners' arcs would overlap along the run between
 * them, the run is shared in proportion to what each wants. An arc may not cut off or run into another part of the
 * ring. Nothing to round (no corner, no radius, every corner square): the very ring given back.
 */
export function roundCorners<R extends readonly Vec2[]>(ring: R, radius: number | ((index: number) => number), options: RoundOptions = {}): R | Vec2[] {
  return roundCornersDetail(ring, radius, options).ring
}

/** roundCorners, and each corner it rounded, with its arc: the ring given back (and no arcs) when nothing rounds. */
export function roundCornersDetail<R extends readonly Vec2[]>(
  ring: R,
  radius: number | ((index: number) => number),
  options: RoundOptions = {},
): { ring: R | Vec2[]; arcs: RoundedArc[] } {
  const none = { ring, arcs: [] }
  if (ring.length < 3) return none
  const radiusAt = typeof radius === 'number' ? () => radius : radius
  if (typeof radius === 'number' && !(radius > 0)) return none
  const c = cleaned(ring)
  const n = c.length
  if (n < 3) return none
  // The index each cleaned point had in the ring, for radius(i).
  const source: number[] = []
  for (let i = 0, k = 0; i < ring.length && k < n; i++) if (ring[i] === c[k]) source[k++] = i
  const winding = Math.sign(signedArea(c)) || 1
  const cum = [0]
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + len(sub(c[i % n], c[i - 1])))
  const perimeter = cum[n]
  if (!(perimeter > 0)) return none
  // A corner that turns the way the ring winds rounds the solid away; on a hole, the other way.
  const away = (turn: number) => turn * winding > 0 !== !!options.solidOutside

  const corners: { i: number; turn: number; convex: boolean }[] = []
  for (let i = 0; i < n; i++) {
    const din = unit(sub(c[i], c[(i - 1 + n) % n]))
    const dout = unit(sub(c[(i + 1) % n], c[i]))
    const turn = Math.atan2(cross(din, dout), dot(din, dout))
    if (Math.abs(turn) >= CORNER_TURN - 1e-9) corners.push({ i, turn: Math.abs(turn), convex: away(turn) })
  }
  const m = corners.length
  if (!m) return none
  const ahead = (from: number, to: number) => {
    const d = cum[to] - cum[from]
    return d <= 0 ? d + perimeter : d
  }
  // How far each corner may reach along each run: to the next corner either way.
  const runFwd = corners.map((k, a) => ahead(k.i, corners[(a + 1) % m].i))
  const runBack = corners.map((_, a) => runFwd[(a - 1 + m) % m])

  const arcAt = (a: number, t: number) => {
    const k = corners[a]
    const A = walk(c, k.i, t, -1)
    const B = walk(c, k.i, t, 1)
    return A && B ? { A, B, arc: fillet(c[k.i], A, B, t) } : null
  }
  /**
   * The ring's own edges within `reach` of corner a, each with how far along the ring its nearer end is from the
   * corner: to the arc at t, every edge whose ends are both further along than t is another part of the ring, which the
   * arc may neither cut off nor run into.
   */
  const ownEdges = (a: number, reach: number): { edge: Edge; d: number }[] => {
    const k = corners[a]
    const out: { edge: Edge; d: number }[] = []
    const from = (j: number) => Math.min(ahead(k.i, j), ahead(j, k.i))
    const p = c[k.i]
    for (let j = 0; j < n; j++) {
      const q = (j + 1) % n
      if (j === k.i || q === k.i) continue
      const [e0, e1] = [c[j], c[q]]
      if (Math.max(e0.x, e1.x) < p.x - reach || Math.min(e0.x, e1.x) > p.x + reach || Math.max(e0.z, e1.z) < p.z - reach || Math.min(e0.z, e1.z) > p.z + reach) continue
      out.push({ edge: [e0, e1], d: Math.min(from(j), from(q)) })
    }
    return out
  }
  /** corner a's arc at t leaves whole the ring's other parts (`own`), the edges it can meet of `solid`, and `solids` */
  const fits = (a: number, t: number, own: readonly { edge: Edge; d: number }[], solid: readonly Edge[], solids: readonly (readonly Vec2[])[]): boolean => {
    const k = corners[a]
    const built = arcAt(a, t)
    if (!built) return false
    const path = pathRound(c, k.i, built.A.p, built.B.p, t, cum, perimeter)
    const edges = [...own.filter((o) => o.d > t + 1e-9).map((o) => o.edge), ...solid]
    return leavesCovered(path, built.arc, edges, solids)
  }

  const want = corners.map((k, a) => {
    const r = radiusAt(source[k.i] ?? k.i)
    if (!(r > 0) || k.turn > MAX_TURN || options.square?.(c[k.i])) return 0
    let t = Math.min(r * Math.tan(k.turn / 2), runFwd[a], runBack[a])
    if (t < NO_ARC) return 0
    // Every arc of this corner up to t lies within 2t of it (fillet's tangent lines meet within 2t): only what is near.
    const reach = 2 * t + 1e-6
    // The shape's other rings may be neither crossed nor cut off; the rings to keep covered not even round the corner.
    const cover = k.convex ? (options.inside ?? []) : []
    const own = ownEdges(a, reach)
    const solid = edgesNear([...(options.others ?? []), ...cover], c[k.i], reach)
    const near = cover.filter((ring) => edgesNear([ring], c[k.i], reach).length || pointInPolygon(c[k.i], ring))
    if (fits(a, t, own, solid, near)) return t
    // Rule 19 (and the ring itself): the largest arc that fits, found by halving.
    let lo = 0
    let hi = t
    for (let h = 0; h < HALVINGS; h++) {
      const mid = (lo + hi) / 2
      if (fits(a, mid, own, solid, near)) lo = mid
      else hi = mid
    }
    t = lo
    return t < NO_ARC ? 0 : t
  })
  // Rule 18: a run two corners both want more of than it has is shared in proportion.
  const take = want.map((w, a) => {
    const b = (a + 1) % m
    const before = (a - 1 + m) % m
    const fwd = want[a] + want[b] > runFwd[a] ? (runFwd[a] * want[a]) / (want[a] + want[b]) : Infinity
    const back = want[before] + want[a] > runBack[a] ? (runBack[a] * want[a]) / (want[before] + want[a]) : Infinity
    return Math.min(w, fwd, back)
  })

  const live = corners
    .map((k, a) => ({ k, t: take[a], built: take[a] >= NO_ARC ? arcAt(a, take[a]) : null }))
    .filter((f): f is { k: (typeof corners)[number]; t: number; built: NonNullable<ReturnType<typeof arcAt>> } => !!f.built)
  if (!live.length) return none

  const out: Vec2[] = []
  for (let f = 0; f < live.length; f++) {
    const cur = live[f]
    const next = live[(f + 1) % live.length]
    out.push(...cur.built.arc)
    // The ring's own points strictly between this arc's end and the next one's start.
    const gap = live.length === 1 ? perimeter : ahead(cur.k.i, next.k.i)
    for (let g = 1; g < n; g++) {
      const j = (cur.k.i + g) % n
      const d = ahead(cur.k.i, j)
      if (j === next.k.i || d >= gap - next.t - 1e-9) break
      if (d > cur.t + 1e-9) out.push(c[j])
    }
  }
  const result = cleaned(out) as Vec2[]
  // An arc that, after all, runs the outline into itself: the outline as it was.
  if (!(result.length >= 3 && (isSimplePolygon(result) || !isSimplePolygon(c)))) return none
  const arcs = live.map(({ k, t, built }) => ({
    index: source[k.i] ?? k.i,
    at: c[k.i],
    path: pathRound(c, k.i, built.A.p, built.B.p, t, cum, perimeter),
    arc: built.arc,
    adds: !k.convex,
  }))
  return { ring: result, arcs }
}

