// v38 (SPEC v38 rule 1): a face laid out flat and drawn on a line that turns. Each copy stands flat at the point of the
// line under its centre, along the line's tangent there; a copy cut at the stretch's end is placed by the line carried
// straight on past that end. Face-local x along the line, y up, z out of the face. Pure: three's Matrix4 only.
import { Matrix4 } from 'three'
import type { Vec2 } from '../../../core/types'

/** Where a stretch of a face stands, copy by copy. */
export interface FaceBend {
  /** the copy's face-local space round `x` (its centre) → the level's space, into `target` */
  place(x: number, target?: Matrix4): Matrix4
  /**
   * A cut copy's place (SPEC v38 rule 1): one reaching past one end of the stretch (a joint, or the face's end) stands by
   * the line at that end, carried straight on, so its halves meet on the line there; any other by its centre `x`.
   * `x0`..`x1` is the copy's drawn extent.
   */
  cutPlace(x: number, x0: number, x1: number, target?: Matrix4): Matrix4
  /** where to break a box over [x0, x1] so each piece is flat enough: the x of the line's nodes strictly inside */
  breaks(x0: number, x1: number): number[]
  /** the bend by value, for a key */
  key: string
}

/** The first i with s[i] > x, in [1, s.length - 1] (so segment i - 1 holds x, the end segments reaching past the ends). */
function segmentAt(s: readonly number[], x: number): number {
  let lo = 1
  let hi = s.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (s[mid] <= x) lo = mid + 1
    else hi = mid
  }
  return lo
}

const unit = (x: number, z: number): Vec2 => {
  const length = Math.hypot(x, z)
  return length < 1e-12 ? { x: 1, z: 0 } : { x: x / length, z: z / length }
}

/**
 * A polyline's bend (SPEC v38 rules 1 and 6): `nodes` from the stretch's start, `s0` face metres at its first node, the
 * face standing at height `base` with its cells' backs `back` metres behind the line (a screen's: half the cell's
 * depth). The tangent at an inner node is the mean of its two segments' directions and turns evenly between nodes;
 * at the two ends it is the end segment's own. Needs at least two distinct nodes.
 */
export function polylineBend(nodes: readonly Vec2[], s0: number, base: number, back: number): FaceBend {
  const points: Vec2[] = [nodes[0]]
  for (const p of nodes.slice(1)) {
    const last = points[points.length - 1]
    if (Math.hypot(p.x - last.x, p.z - last.z) > 1e-9) points.push(p)
  }
  const s = [s0]
  const runs: Vec2[] = []
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x
    const dz = points[i].z - points[i - 1].z
    const length = Math.hypot(dx, dz)
    s.push(s[i - 1] + length)
    runs.push({ x: dx / length, z: dz / length })
  }
  const lengths = runs.map((_, i) => s[i + 1] - s[i])
  const tangents: Vec2[] = points.map((_, i) =>
    i === 0 ? runs[0] : i === runs.length ? runs[runs.length - 1] : unit(runs[i - 1].x + runs[i].x, runs[i - 1].z + runs[i].z),
  )
  // Each node's tangent holds for no length: it turns into the segment's own over half the shorter segment beside it,
  // so a long straight segment beside a curve keeps its own direction but for its last few centimetres.
  const blend = (i: number) => (i === 0 || i === runs.length ? 0 : Math.min(lengths[i - 1], lengths[i]) / 2)
  const mix = (p: Vec2, q: Vec2, t: number) => unit(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)
  const start = s[0]
  const end = s[s.length - 1]
  const place = (x: number, target = new Matrix4()) => {
    const i = segmentAt(s, x) - 1
    const run = runs[i]
    const from = points[i]
    const u = x - s[i]
    const [near, far] = [blend(i), blend(i + 1)]
    // Past either end the line carries straight on, along its end segment.
    const tangent =
      x <= start || x >= end ? run : u < near ? mix(tangents[i], run, u / near) : u > lengths[i] - far ? mix(run, tangents[i + 1], (u - lengths[i] + far) / far) : run
    const px = from.x + run.x * u
    const pz = from.z + run.z * u
    // (along, up, out) right-handed, out = (−tz, tx) as a screen's segmentOut; then face x back to the copy's centre.
    const [ax, az, ox, oz] = [tangent.x, tangent.z, -tangent.z, tangent.x]
    return target.set(ax, 0, ox, px - ax * x - ox * back, 0, 1, 0, base, az, 0, oz, pz - az * x - oz * back, 0, 0, 0, 1)
  }
  return bendOf(start, end, place, s.slice(1, -1), JSON.stringify([points, s0, base, back]))
}

/**
 * A bend from its stretch [start, end] in face metres, its copy-by-copy place (carrying straight on past either end),
 * the x where its boxes break, and its key: the cut copies' rule (cutPlace) is the same for every line.
 */
export function bendOf(start: number, end: number, place: (x: number, target?: Matrix4) => Matrix4, nodes: readonly number[], key: string): FaceBend {
  return {
    place,
    cutPlace(x, x0, x1, target) {
      const pastEnd = x1 > end + 1e-9
      const pastStart = x0 < start - 1e-9
      if (pastEnd && !pastStart) return place(end, target)
      if (pastStart && !pastEnd) return place(start, target)
      return place(x, target)
    },
    breaks(x0, x1) {
      return nodes.filter((at) => at > x0 + 1e-9 && at < x1 - 1e-9)
    },
    key,
  }
}
