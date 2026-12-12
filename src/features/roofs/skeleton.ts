// The straight skeleton of a simple polygon (SPEC v15 rule 15): every edge moves inward at one speed, and each
// edge's face is the ground it sweeps before it meets the others. A hip roof is that, every face rising from its edge
// at one pitch. Worked out by stepping the shrinking outline from one event to the next: an edge shrinking to nothing
// (its two ends meet), or a reflex corner running into an edge across from it, which splits the outline in two. The
// next event is found by trying every one, which is plenty for a roof's handful of edges and keeps it plain. Pure.
import { isSimplePolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'

/** One edge's face: a ring that starts with the edge itself (node i, then node i + 1) and goes on round the face. */
export interface SkeletonFace {
  /** the edge, from polygon[edge] to polygon[edge + 1] */
  edge: number
  polygon: Vec2[]
}

interface Line {
  /** along the edge, unit */
  dir: Vec2
  /** into the polygon, unit */
  n: Vec2
  /** dot(n, x) = c + t is the edge's line once it has moved in by t */
  c: number
}

/** A corner of the shrinking outline, between the line of edge L (behind it) and edge R (ahead). */
interface Corner {
  p: Vec2
  /** how far it moves per unit the edges move in; null when L and R face each other head on */
  v: Vec2 | null
  L: number
  R: number
  /** where this corner started out: its track from there is a seam between faces L and R */
  start: Vec2
}

const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, z: a.z * k })
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z
const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z)

function area(ring: readonly Vec2[]): number {
  let twice = 0
  ring.forEach((a, i) => {
    twice += cross(a, ring[(i + 1) % ring.length])
  })
  return twice / 2
}

/** How far inside edge `line`'s own line (where it started) a point is: a hip face's height over its eave, per unit of pitch. */
export const inwardDistance = (polygon: readonly Vec2[], edge: number, p: Vec2): number => {
  const a = polygon[edge]
  const b = polygon[(edge + 1) % polygon.length]
  const length = dist(a, b)
  const way = area(polygon) > 0 ? 1 : -1
  return (way * cross(sub(b, a), sub(p, a))) / length
}

/**
 * The faces of the polygon's straight skeleton, one per edge, or null for a polygon it cannot do (crossing, a zero
 * length edge, or a step that went wrong: the faces must tile the polygon). Either winding.
 */
export function straightSkeleton(polygon: readonly Vec2[]): SkeletonFace[] | null {
  const count = polygon.length
  if (count < 3) return null
  const signed = area(polygon)
  if (Math.abs(signed) < 1e-12) return null
  // Worked counter-clockwise; a clockwise outline is read backwards and its faces turned back at the end.
  const ccw = signed > 0
  const ring = ccw ? [...polygon] : [...polygon].reverse()
  const faces = skeletonCcw(ring)
  if (!faces) return null
  const result = faces.map(({ edge, polygon: face }): SkeletonFace => {
    if (ccw) return { edge, polygon: face }
    // Edge k of the reversed ring is the original edge count - 2 - k, run the other way.
    const [first, second, ...rest] = face
    return { edge: (2 * count - 2 - edge) % count, polygon: [second, first, ...rest.reverse()] }
  })
  return result.sort((p, q) => p.edge - q.edge)
}

function skeletonCcw(ring: readonly Vec2[]): SkeletonFace[] | null {
  const count = ring.length
  const xs = ring.map((p) => p.x)
  const zs = ring.map((p) => p.z)
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
  /** closer than this is the same point */
  const near = 1e-9 * size
  /** a corner this far past an edge's end still meets the edge */
  const reach = 1e-7 * size
  const lines: Line[] = []
  for (let i = 0; i < count; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % count]
    const length = dist(a, b)
    if (length < 1e-9 * Math.max(size, 1)) return null
    const dir = scale(sub(b, a), 1 / length)
    const n = { x: -dir.z, z: dir.x }
    lines.push({ dir, n, c: dot(n, a) })
  }

  // How a corner between two edges moves: along their bisector, at the speed that keeps it on both lines.
  const velocity = (L: number, R: number): Vec2 | null => {
    const [nl, nr] = [lines[L].n, lines[R].n]
    const den = 1 + dot(nl, nr)
    if (den < 1e-10) return null
    return scale(add(nl, nr), 1 / den)
  }
  const corner = (p: Vec2, L: number, R: number): Corner => ({ p, L, R, start: p, v: velocity(L, R) })

  const seams: [Vec2, Vec2][][] = lines.map(() => [])
  const seam = (edge: number, p: Vec2, q: Vec2) => {
    if (dist(p, q) > near) seams[edge].push([p, q])
  }
  const retire = (c: Corner, at: Vec2) => {
    seam(c.L, c.start, at)
    seam(c.R, c.start, at)
  }
  /** An outline with nothing left inside it: its corners stop, and each of its sides is a seam of its own edge's face. */
  const finish = (outline: Corner[]) => {
    for (const c of outline) retire(c, c.p)
    if (outline.length < 2) return
    outline.forEach((c, k) => seam(c.R, c.p, outline[(k + 1) % outline.length].p))
  }

  let outlines: Corner[][] = [ring.map((p, i) => corner(p, (i + count - 1) % count, i))]
  let time = 0

  /**
   * A corner whose two edges face each other head on (their lines have met, as along the ridge of a straight wing)
   * would move infinitely fast: the two edges cancel where they overlap. The nearer neighbour's corner is where
   * that ends; the stretch between is a seam of both faces.
   */
  const settle = () => {
    for (let guard = 0; guard < 10 * count + 10; guard++) {
      let changed = false
      const kept: Corner[][] = []
      for (const outline of outlines) {
        if (outline.length < 3) {
          finish(outline)
          changed = true
          continue
        }
        const k = outline.findIndex((c) => c.v === null)
        if (k < 0) {
          kept.push(outline)
          continue
        }
        changed = true
        const n = outline.length
        const x = outline[k]
        const prev = outline[(k + n - 1) % n]
        const next = outline[(k + 1) % n]
        const [toPrev, toNext] = [dist(prev.p, x.p), dist(next.p, x.p)]
        retire(x, x.p)
        let replaced: Corner[]
        if (Math.abs(toPrev - toNext) <= reach) {
          seam(x.L, x.p, prev.p)
          seam(x.R, x.p, prev.p)
          retire(prev, prev.p)
          retire(next, next.p)
          const y = corner(prev.p, prev.L, next.R)
          replaced = n === 3 ? [y] : without(outline, [k, (k + n - 1) % n, (k + 1) % n], (k + n - 1) % n, y)
        } else if (toPrev < toNext) {
          seam(x.L, x.p, prev.p)
          seam(x.R, x.p, prev.p)
          retire(prev, prev.p)
          replaced = without(outline, [k, (k + n - 1) % n], (k + n - 1) % n, corner(prev.p, prev.L, x.R))
        } else {
          seam(x.L, x.p, next.p)
          seam(x.R, x.p, next.p)
          retire(next, next.p)
          replaced = without(outline, [k, (k + 1) % n], k, corner(next.p, x.L, next.R))
        }
        kept.push(replaced)
      }
      outlines = kept
      if (!changed) return
    }
  }

  const limit = 40 * count * count + 100
  for (let step = 0; step < limit; step++) {
    settle()
    if (outlines.length === 0) break
    // The next event, over every outline: [delay, outline, corner, edge hit (-1 for an edge shrinking away)].
    let best: { dt: number; o: number; k: number; j: number } | null = null
    const offer = (dt: number, o: number, k: number, j: number) => {
      // An edge closing wins a tie with a split, which then comes straight after with nothing left to do.
      if (!best || dt < best.dt - 1e-12 || (Math.abs(dt - best.dt) <= 1e-12 && j < 0 && best.j >= 0)) best = { dt, o, k, j }
    }
    outlines.forEach((outline, o) => {
      const n = outline.length
      outline.forEach((u, k) => {
        const w = outline[(k + 1) % n]
        const along = lines[u.R].dir
        const rate = dot(sub(w.v!, u.v!), along)
        if (rate < -1e-12) offer(Math.max(0, dot(sub(w.p, u.p), along) / -rate), o, k, -1)
      })
      outline.forEach((v, k) => {
        // Only a reflex corner can run into another edge.
        if (cross(lines[v.L].dir, lines[v.R].dir) > -1e-12) return
        for (let j = 0; j < n; j++) {
          if (j === k || (j + 1) % n === k) continue
          const a = outline[j]
          const b = outline[(j + 1) % n]
          const line = lines[a.R]
          const gap = dot(line.n, v.p) - (line.c + time)
          const closing = 1 - dot(line.n, v.v!)
          if (closing <= 1e-12 || gap < -reach) continue
          const dt = Math.max(0, gap / closing)
          const hit = add(v.p, scale(v.v!, dt))
          const from = add(a.p, scale(a.v!, dt))
          const to = add(b.p, scale(b.v!, dt))
          const at = dot(sub(hit, from), line.dir)
          if (at < -reach || at > dot(sub(to, from), line.dir) + reach) continue
          offer(dt, o, k, j)
        }
      })
    })
    if (!best) return null
    const { dt, o, k, j } = best as { dt: number; o: number; k: number; j: number }
    time += dt
    for (const outline of outlines) for (const c of outline) c.p = add(c.p, scale(c.v!, dt))
    const outline = outlines[o]
    const n = outline.length
    if (j < 0) {
      // An edge shrank away: its two corners become one.
      const u = outline[k]
      const w = outline[(k + 1) % n]
      const at = scale(add(u.p, w.p), 0.5)
      retire(u, at)
      retire(w, at)
      outlines[o] = without(outline, [k, (k + 1) % n], k, corner(at, u.L, w.R))
    } else {
      // A reflex corner hit edge j: the outline splits there into two.
      const v = outline[k]
      retire(v, v.p)
      const F = outline[j].R
      const first = [corner(v.p, v.L, F)]
      for (let i = (j + 1) % n; i !== k; i = (i + 1) % n) first.push(outline[i])
      const second = [corner(v.p, F, v.R)]
      for (let i = (k + 1) % n; i !== (j + 1) % n; i = (i + 1) % n) second.push(outline[i])
      outlines.splice(o, 1, first, second)
    }
  }
  if (outlines.length) return null

  const faces: SkeletonFace[] = []
  // Seams are joined at this distance, and the faces are tidied at the same one, so the two agree.
  const join = 1e-6 * size
  for (let edge = 0; edge < count; edge++) {
    const chained = chain(ring[edge], ring[(edge + 1) % count], seams[edge], join)
    const face = chained && tidied(chained, join)
    // A face that still crosses itself is a step that went wrong: no hip on such an outline.
    if (!face || !isSimplePolygon(face)) return null
    faces.push({ edge, polygon: face })
  }
  // The faces must tile the outline: anything else is a step that went wrong.
  const total = faces.reduce((sum, face) => sum + area(face.polygon), 0)
  if (faces.some((face) => area(face.polygon) < -1e-9 * size * size)) return null
  if (Math.abs(total - area(ring)) > 1e-6 * Math.max(1, area(ring))) return null
  return faces
}

/**
 * A face's ring without repeated corners or spurs of no width (out to a point and straight back), both left by events
 * closer together than `join`. The edge's own two corners stay first.
 */
function tidied(ring: readonly Vec2[], join: number): Vec2[] | null {
  let out = [...ring]
  for (let changed = true; changed && out.length >= 3; ) {
    changed = false
    for (let i = 0; i < out.length && out.length >= 3; i++) {
      const prev = out[(i + out.length - 1) % out.length]
      const p = out[i]
      const next = out[(i + 1) % out.length]
      const repeated = dist(p, next) <= join
      // Out to p and straight back: prev and next on one line through p, both on the same side of it.
      const back = sub(prev, p)
      const on = sub(next, p)
      const spur = Math.abs(cross(back, on)) <= join * Math.max(dist(prev, p), dist(next, p)) && dot(back, on) > 0
      // Never one of the edge's own corners, which start the ring.
      const drop = repeated ? (i + 1) % out.length : spur ? i : -1
      if (drop < 0 || drop < 2) continue
      out = out.filter((_, k) => k !== drop)
      changed = true
      i--
    }
  }
  return out.length >= 3 ? out : null
}

/** The outline with the corners at `drop` taken out and `put` standing where index `at` was. */
function without(outline: readonly Corner[], drop: number[], at: number, put: Corner): Corner[] {
  const out: Corner[] = []
  outline.forEach((c, i) => {
    if (i === at) out.push(put)
    else if (!drop.includes(i)) out.push(c)
  })
  return out
}

/** A face's ring: from the edge's end round its seams back to its start, or null when they do not close. */
function chain(start: Vec2, end: Vec2, seams: readonly [Vec2, Vec2][], join: number): Vec2[] | null {
  const same = (p: Vec2, q: Vec2) => dist(p, q) <= join
  const pool = seams.filter(([p, q], i) => !seams.slice(0, i).some(([r, s]) => (same(p, r) && same(q, s)) || (same(p, s) && same(q, r))))
  const used = new Set<number>()
  const ring = [start, end]
  let at = end
  let from = start
  for (let guard = 0; guard <= pool.length; guard++) {
    // Several seams can leave one point; the one turning most to the left keeps to this face's side.
    let pick = -1
    let pickTo: Vec2 | null = null
    let bestTurn = Infinity
    pool.forEach(([p, q], i) => {
      if (used.has(i)) return
      const to = same(p, at) ? q : same(q, at) ? p : null
      if (!to) return
      const inDir = sub(at, from)
      const outDir = sub(to, at)
      // Clockwise turn angle from the way in: the smallest keeps the face on the left.
      const turn = Math.PI - Math.atan2(cross(inDir, outDir), dot(inDir, outDir))
      if (turn < bestTurn) {
        bestTurn = turn
        pick = i
        pickTo = to
      }
    })
    if (pick < 0 || !pickTo) return null
    used.add(pick)
    if (same(pickTo, start)) return ring
    from = at
    at = pickTo
    ring.push(pickTo)
  }
  return null
}
