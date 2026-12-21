// v48 (SPEC v48 rule 13): as much as fits where an exact push folds onto itself (a jog shorter than the push, two faces
// nearer than twice it). The band out from a line is then the union of each piece's strip (and the wedge each corner
// leaves open), so what overlaps is trimmed away; a pushed line is that band's far side. Curves come out sampled here
// only: offsetPath (path.ts) stays the exact answer wherever it has one.
import type { MultiPolygon, Pair, Polygon } from 'polygon-clipping'
import { distance } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { polyline } from '../walls/arc'
import { clipped } from './clip'
import type { Outline } from './path'

/** a corner's mitre reaching further than this many pushes is cut square (a bevel) */
const MITRE_LIMIT = 4
/** what is left smaller than this, square metres, is nothing */
const AREA_MIN = 1e-6

interface Piece {
  a: Vec2
  b: Vec2
  /** the push of the edge it was sampled from */
  d: number
}

/** The line's curves sampled into straight pieces, each with its edge's push. */
function pieces(line: Outline, closed: boolean, d: (edge: number) => number): Piece[] {
  const n = line.nodes.length
  const count = closed ? n : n - 1
  const out: Piece[] = []
  for (let i = 0; i < count; i++) {
    const points = polyline({ a: line.nodes[i], b: line.nodes[(i + 1) % n], bulge: line.bulges[i] ?? 0 })
    for (let k = 0; k + 1 < points.length; k++) if (distance(points[k], points[k + 1]) > 1e-9) out.push({ a: points[k], b: points[k + 1], d: d(i) })
  }
  return out
}

const leftOf = (a: Vec2, b: Vec2): Vec2 => {
  const length = distance(a, b)
  return { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
}
const moved = (p: Vec2, n: Vec2, d: number): Vec2 => ({ x: p.x + n.x * d, z: p.z + n.z * d })
const pair = (p: Vec2): Pair => [p.x, p.z]
const ring = (points: readonly Vec2[]): Polygon => [[...points.map(pair), pair(points[0])]]

/** Where the lines through p1→p2 and q1→q2 cross; null when they are parallel. */
function crossing(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): Vec2 | null {
  const r = { x: p2.x - p1.x, z: p2.z - p1.z }
  const s = { x: q2.x - q1.x, z: q2.z - q1.z }
  const denominator = r.x * s.z - r.z * s.x
  if (Math.abs(denominator) < 1e-12) return null
  const t = ((q1.x - p1.x) * s.z - (q1.z - p1.z) * s.x) / denominator
  return { x: p1.x + r.x * t, z: p1.z + r.z * t }
}

/** Each piece's strip out to its push, and at each corner turning away from the push the wedge between two strips. */
function strips(all: readonly Piece[], closed: boolean): Polygon[] {
  const out: Polygon[] = []
  const shifted = all.map((piece) => {
    const n = leftOf(piece.a, piece.b)
    return { ...piece, pa: moved(piece.a, n, piece.d), pb: moved(piece.b, n, piece.d) }
  })
  for (const s of shifted) out.push(ring([s.a, s.b, s.pb, s.pa]))
  const joints = closed ? shifted.length : shifted.length - 1
  for (let i = 0; i < joints; i++) {
    const before = shifted[i]
    const after = shifted[(i + 1) % shifted.length]
    const t = { x: before.b.x - before.a.x, z: before.b.z - before.a.z }
    const u = { x: after.b.x - after.a.x, z: after.b.z - after.a.z }
    // Turning left (cross < 0, the left normal being (z, -x)) closes a left push's strips together; the other way opens them.
    const turn = t.x * u.z - t.z * u.x
    const push = (before.d + after.d) / 2
    if (turn * push <= 0) continue
    const corner = before.b
    const mitre = crossing(before.pa, before.pb, after.pa, after.pb)
    const far = mitre && distance(mitre, corner) <= MITRE_LIMIT * Math.abs(push)
    out.push(ring(far ? [corner, before.pb, mitre, after.pa] : [corner, before.pb, after.pa]))
  }
  return out
}

const shoelace = (points: readonly Pair[]): number => {
  let sum = 0
  for (let i = 0; i + 1 < points.length; i++) sum += points[i][0] * points[i + 1][1] - points[i + 1][0] * points[i][1]
  return sum / 2
}

/** The largest piece's outline (its holes left out: a floor or roof holds none), points in line dropped. */
function largest(shape: MultiPolygon): Vec2[] | null {
  let best: Pair[] | null = null
  let bestArea = AREA_MIN
  for (const polygon of shape) {
    const area = Math.abs(shoelace(polygon[0]))
    if (area > bestArea) [best, bestArea] = [polygon[0], area]
  }
  if (!best) return null
  const points = best.slice(0, -1).map(([x, z]) => ({ x, z }))
  return points.filter((p, i) => {
    const q = points[(i - 1 + points.length) % points.length]
    const r = points[(i + 1) % points.length]
    return distance(p, q) > 1e-9 && Math.abs((p.x - q.x) * (r.z - p.z) - (p.z - q.z) * (r.x - p.x)) > 1e-12
  })
}

/** The union of the strips, its largest piece; none where even the grids leave the clipper stuck (v49: it threw). */
function swept(all: readonly Piece[], closed: boolean): Vec2[] | null {
  const polygons = strips(all, closed)
  if (polygons.length === 0) return null
  try {
    return largest(clipped('union', polygons[0], ...polygons.slice(1)))
  } catch {
    return null
  }
}

/** The band `width` out from an open line on `side` (+1 left, -1 right), trimmed where it overlaps itself. */
export function trimmedBand(line: Outline, width: number, side: 1 | -1): Outline | null {
  const outline = swept(pieces(line, false, () => side * width), false)
  return outline && outline.length >= 3 ? { nodes: outline, bulges: outline.map(() => 0) } : null
}

/** The distance from p to the nearest of `all`. */
function offLine(p: Vec2, all: readonly Piece[]): number {
  let best = Infinity
  for (const { a, b } of all) {
    const ab = { x: b.x - a.x, z: b.z - a.z }
    const length = ab.x * ab.x + ab.z * ab.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / length))
    best = Math.min(best, distance(p, { x: a.x + ab.x * t, z: a.z + ab.z * t }))
  }
  return best
}

/**
 * An open line pushed `d(edge)` to its left (negative: right) where the exact push folds: the far side of its trimmed
 * band, from where its start's square end lands to where its end's does. Null when the band has no such side.
 */
export function trimmedLine(line: Outline, d: (edge: number) => number): Vec2[] | null {
  const all = pieces(line, false, d)
  if (all.length === 0) return null
  const outline = swept(all, false)
  if (!outline) return null
  const first = all[0]
  const last = all[all.length - 1]
  const start = moved(first.a, leftOf(first.a, first.b), first.d)
  const end = moved(last.b, leftOf(last.a, last.b), last.d)
  const nearest = (p: Vec2) => outline.reduce((best, q, i) => (distance(q, p) < distance(outline[best], p) ? i : best), 0)
  const [i, j] = [nearest(start), nearest(end)]
  if (i === j || distance(outline[i], start) > 1e-4 || distance(outline[j], end) > 1e-4) return null
  const n = outline.length
  const walk = (step: 1 | -1) => {
    const path: Vec2[] = []
    for (let k = i; ; k = (k + step + n) % n) {
      path.push(outline[k])
      if (k === j) return path
    }
  }
  // The near side runs along the line itself; the far side stays the push away from it.
  const reach = (path: readonly Vec2[]) => Math.min(...path.slice(1, -1).map((p) => offLine(p, all)), Infinity)
  const [forward, back] = [walk(1), walk(-1)]
  return reach(forward) >= reach(back) ? forward : back
}
