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
    if (left <= seg) {
      const f = seg > 0 ? left / seg : 0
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

/** True when no point of `rings` falls in the piece between the ring's own path A..B round the corner and the fillet. */
function leavesCovered(path: readonly Vec2[], arc: readonly Vec2[], rings: readonly (readonly Vec2[])[]): boolean {
  const cap = [...path, ...arc.slice(1, -1).reverse()]
  const xs = cap.map((p) => p.x)
  const zs = cap.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs) - 1e-7, Math.max(...xs) + 1e-7, Math.min(...zs) - 1e-7, Math.max(...zs) + 1e-7]
  const onPath = (p: Vec2) => path.some((a, i) => i < path.length - 1 && offSegment(p, a, path[i + 1]) <= 1e-7)
  const onArc = (p: Vec2) => arc.some((a, i) => i < arc.length - 1 && offSegment(p, a, arc[i + 1]) <= 1e-7)
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]
      const q = ring[(i + 1) % ring.length]
      if (Math.max(p.x, q.x) < x0 || Math.min(p.x, q.x) > x1 || Math.max(p.z, q.z) < z0 || Math.min(p.z, q.z) > z1) continue
      // A point in the piece cut off, or on the ring's own path there but not on the arc that now bounds it.
      if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1 && !onArc(p) && (pointInPolygon(p, cap) || onPath(p))) return false
      // An edge crossing the arc runs into the piece.
      for (let k = 0; k < arc.length - 1; k++) if (properlyCross(p, q, arc[k], arc[k + 1])) return false
    }
  }
  return true
}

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
  if (ring.length < 3) return ring
  const radiusAt = typeof radius === 'number' ? () => radius : radius
  if (typeof radius === 'number' && !(radius > 0)) return ring
  const c = cleaned(ring)
  const n = c.length
  if (n < 3) return ring
  // The index each cleaned point had in the ring, for radius(i).
  const source: number[] = []
  for (let i = 0, k = 0; i < ring.length && k < n; i++) if (ring[i] === c[k]) source[k++] = i
  const winding = Math.sign(signedArea(c)) || 1
  const cum = [0]
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + len(sub(c[i % n], c[i - 1])))
  const perimeter = cum[n]
  if (!(perimeter > 0)) return ring

  const corners: { i: number; turn: number; convex: boolean }[] = []
  for (let i = 0; i < n; i++) {
    const din = unit(sub(c[i], c[(i - 1 + n) % n]))
    const dout = unit(sub(c[(i + 1) % n], c[i]))
    const turn = Math.atan2(cross(din, dout), dot(din, dout))
    if (Math.abs(turn) >= CORNER_TURN - 1e-9) corners.push({ i, turn: Math.abs(turn), convex: turn * winding > 0 })
  }
  const m = corners.length
  if (!m) return ring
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
  /** what every other part of the ring is, to the arc at corner a: it may neither cut it off nor run into it */
  const othersOf = (a: number, t: number): Vec2[][] => {
    const k = corners[a]
    const out: Vec2[] = []
    for (let g = 1; g < n; g++) {
      const j = (k.i + g) % n
      if (Math.min(ahead(k.i, j), ahead(j, k.i)) > t + 1e-9) out.push(c[j])
    }
    return out.length >= 2 ? [out] : []
  }
  const fits = (a: number, t: number): boolean => {
    const k = corners[a]
    const built = arcAt(a, t)
    if (!built) return false
    const path = pathRound(c, k.i, built.A.p, built.B.p, t, cum, perimeter)
    const rings = [...othersOf(a, t).map(openPath), ...(k.convex ? (options.inside ?? []) : [])]
    return leavesCovered(path, built.arc, rings)
  }

  const want = corners.map((k, a) => {
    const r = radiusAt(source[k.i] ?? k.i)
    if (!(r > 0) || k.turn > MAX_TURN || options.square?.(c[k.i])) return 0
    let t = Math.min(r * Math.tan(k.turn / 2), runFwd[a], runBack[a])
    if (t < NO_ARC) return 0
    if (fits(a, t)) return t
    // Rule 19 (and the ring itself): the largest arc that fits, found by halving.
    let lo = 0
    let hi = t
    for (let h = 0; h < HALVINGS; h++) {
      const mid = (lo + hi) / 2
      if (fits(a, mid)) lo = mid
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
  if (!live.length) return ring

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
  return result.length >= 3 && (isSimplePolygon(result) || !isSimplePolygon(c)) ? result : ring
}

/** an open path as segments for leavesCovered: its points, closed back on itself only by a zero-length edge */
const openPath = (points: readonly Vec2[]): Vec2[] => [...points, ...points.slice(0, -1).reverse()]
