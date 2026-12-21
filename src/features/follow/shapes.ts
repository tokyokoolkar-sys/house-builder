// v48 (SPEC v48 rules 13, 16, 18, 19): the shapes followers are made of, from a line of straight and curved edges: a
// band out from it (a strip, a canopy), a row of columns along it, and a polyline for a screen. Pure.
import { distance } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { isSimpleOutline } from '../roofs/outline'
import { arcLength, arcOf, pointAt, polyline, subBulge, tangentAt, type Curve } from '../walls/arc'
import { offsetPath, type Outline } from './path'
import { trimmedBand } from './trim'

/** a band's far edge never comes nearer a curve's centre than this, metres: a tight curve narrows the band to it */
const NARROW_MIN = 0.05

const edgesOf = (line: Outline, closed: boolean): Curve[] =>
  line.bulges.slice(0, closed ? line.nodes.length : line.nodes.length - 1).map((bulge, i) => ({ a: line.nodes[i], b: line.nodes[(i + 1) % line.nodes.length], bulge }))

/**
 * Per edge, the push to the left that takes it `width` out on `side` (+1 left, -1 right): on a curve whose centre is on
 * that side, no nearer the centre than NARROW_MIN (round 3 Q5: a strip inside a tight curve narrows to its centre).
 */
function reaches(line: Outline, width: number, side: 1 | -1): number[] {
  return edgesOf(line, false).map((edge) => {
    const d = side * width
    const arc = arcOf(edge)
    if (!arc) return d
    const sign = Math.sign(arc.sweep)
    return arc.radius + sign * d >= NARROW_MIN ? d : sign * (NARROW_MIN - arc.radius)
  })
}

/**
 * Whether pushing the line (`d` per edge, + to the left) takes some curve to or past its centre: a row or a screen
 * there has no line to stand on, so it draws nothing (round 3 Q5), where a strip narrows to the centre (reaches).
 */
export function passesCentre(line: Outline, d: number | readonly number[]): boolean {
  return edgesOf(line, false).some((edge, i) => {
    const arc = arcOf(edge)
    const push = typeof d === 'number' ? d : (d[i] ?? 0)
    return arc !== null && arc.radius + Math.sign(arc.sweep) * push < NARROW_MIN
  })
}

/**
 * The band `width` out from an open line on `side`: the line, its ends square across to the far edge, and back along
 * it, its curves exact. Where that folds onto itself (a jog shorter than the width, two faces nearer than twice it), the
 * band trimmed where it overlaps, its curves sampled (round 3 Q5); null when nothing is left.
 */
export function band(line: Outline, width: number, side: 1 | -1): Outline | null {
  const far = offsetPath(line, false, reaches(line, width, side))
  if (far) {
    const nodes = [...line.nodes, ...[...far.nodes].reverse()]
    const bulges = [...line.bulges, 0, ...[...far.bulges].reverse().map((b) => -b + 0), 0]
    if (isSimpleOutline(nodes, bulges)) return { nodes: nodes.map((p) => ({ ...p })), bulges }
  }
  return trimmedBand(line, width, side)
}

/**
 * A closed line as two open ones meeting flush: cut at the middle of its first edge and of the edge halfway round, so
 * each band's square end lies on the other's (a floor or roof outline holds no hole).
 */
export function splitLoop(loop: Outline): [Outline, Outline] {
  const edges = edgesOf(loop, true)
  const n = edges.length
  const m = Math.max(1, Math.floor(n / 2))
  const cut = (edge: Curve) => {
    const length = arcLength(edge)
    return { at: pointAt(edge, length / 2), before: subBulge(edge, 0, length / 2), after: subBulge(edge, length / 2, length) }
  }
  const [first, middle] = [cut(edges[0]), cut(edges[m])]
  const between = (from: number, to: number) => Array.from({ length: to - from }, (_, j) => (from + j) % n)
  const one: Outline = {
    nodes: [first.at, ...between(1, m + 1).map((i) => ({ ...loop.nodes[i] })), middle.at],
    bulges: [first.after, ...between(1, m).map((i) => loop.bulges[i]), middle.before],
  }
  const other: Outline = {
    nodes: [middle.at, ...between(m + 1, n + 1).map((i) => ({ ...loop.nodes[i] })), first.at],
    bulges: [middle.after, ...between(m + 1, n).map((i) => loop.bulges[i]), first.before],
  }
  return [one, other]
}

/** Whether the line turns where `before` meets `after`: a corner, where a column always stands. */
function turns(before: Curve, after: Curve): boolean {
  const t = tangentAt(before, arcLength(before))
  const u = tangentAt(after, 0)
  return Math.abs(t.x * u.z - t.z * u.x) > 1e-6 || t.x * u.x + t.z * u.z < 0
}

/** The point `along` metres into a stretch of edges. */
function pointAlong(edges: readonly Curve[], along: number): Vec2 {
  let left = along
  for (const edge of edges) {
    const length = arcLength(edge)
    if (left <= length + 1e-9) return pointAt(edge, Math.min(length, Math.max(0, left)))
    left -= length
  }
  const last = edges[edges.length - 1]
  return { ...last.b }
}

/**
 * Rule 18: a row along the line, one at every corner and end, and evenly between, the fewest that keep every gap at
 * most `spacing`, measured along curves. A closed line has no ends: its first corner is not counted twice.
 */
export function rowAlong(line: Outline, closed: boolean, spacing: number): Vec2[] {
  const edges = edgesOf(line, closed)
  const n = edges.length
  if (n === 0) return []
  // Where each stretch between corners starts: an open line at its first point too; a closed one with none, anywhere.
  const turning = edges.map((_, i) => i).filter((i) => (closed || i > 0) && turns(edges[(i - 1 + n) % n], edges[i]))
  const starts = closed ? (turning.length ? turning : [0]) : [0, ...turning]
  const points: Vec2[] = []
  starts.forEach((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : closed ? starts[0] + n : n
    const stretch = Array.from({ length: end - start }, (_, j) => edges[(start + j) % n])
    const length = stretch.reduce((sum, edge) => sum + arcLength(edge), 0)
    const gaps = Math.max(1, Math.ceil(length / spacing - 1e-9))
    for (let g = 0; g < gaps; g++) points.push(pointAlong(stretch, (length * g) / gaps))
  })
  if (!closed) points.push({ ...edges[n - 1].b })
  // Two at one place (a stretch of no length) are one.
  return points.filter((p, i) => points.findIndex((q) => distance(p, q) < 1e-6) === i)
}

/** An open line as a screen's points: each curve drawn as its sampled points (a railing has no curves of its own). */
export function linePoints(line: Outline): Vec2[] {
  const edges = edgesOf(line, false)
  return [...edges.flatMap((edge) => polyline(edge).slice(0, -1)), { ...edges[edges.length - 1].b }]
}

/** Every coordinate to a micrometre, so a follower worked out again from the same source is the same text. */
export const tidyPoint = (p: Vec2): Vec2 => ({ x: Math.round(p.x * 1e6) / 1e6 + 0, z: Math.round(p.z * 1e6) / 1e6 + 0 })
