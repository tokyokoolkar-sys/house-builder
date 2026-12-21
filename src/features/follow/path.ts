// v48 (SPEC v48 rules 12, 13): outlines and lines of straight and curved edges, exactly: pushed sideways (each straight
// edge along its normal, each curve onto the circle beside it), and a floor's rounded corners turned back into curved
// edges, so a follower stores points and bends as a drawn part does. Edge i runs from nodes[i] to nodes[i + 1] (round
// to nodes[0] when closed) and bends by bulges[i], the signed sagitta arcOf reads. Pure.
import { distance } from '../../core/geometry'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { resolvedFloor, floorOutline } from '../floors/floorOutline'
import { roundFloorDetail, roundnessOf } from '../floors/roundness'
import { isSimpleOutline, sampleOutline } from '../roofs/outline'
import { arcOf, closestAlong, lineCircle, circleCircle, subBulge, type Curve } from '../walls/arc'

export interface Outline {
  nodes: Vec2[]
  /** one per edge: as many as nodes when closed, one fewer when open */
  bulges: number[]
}

/** closer than this, two points are one */
const SAME = 1e-7
/** a bulge this small is a straight edge */
const STRAIGHT = 1e-9
const TURN = 2 * Math.PI

const wrap = (angle: number) => ((angle % TURN) + TURN) % TURN
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
const scale = (v: Vec2, s: number): Vec2 => ({ x: v.x * s, z: v.z * s })
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z
const middle = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })

/** A chord's left normal, as arcOf reads a bulge's side. */
function leftOf(a: Vec2, b: Vec2): Vec2 {
  const length = distance(a, b) || 1
  return { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
}

const edgeAt = (outline: Outline, closed: boolean, i: number): Curve => ({
  a: outline.nodes[i],
  b: outline.nodes[closed ? (i + 1) % outline.nodes.length : i + 1],
  bulge: outline.bulges[i] ?? 0,
})

const edgeCount = (outline: Outline, closed: boolean) => (closed ? outline.nodes.length : outline.nodes.length - 1)

/** The signed bulge of the arc from a through m to b (a straight edge, 0, when the three are in line). */
export function bulgeThrough(a: Vec2, m: Vec2, b: Vec2): number {
  const chord = distance(a, b)
  if (chord <= SAME) return 0
  const left = leftOf(a, b)
  const off = dot(sub(m, middle(a, b)), left)
  if (Math.abs(off) <= STRAIGHT) return 0
  // The circle through the three: its centre on the chord's bisector, `t` along the left normal from the chord's middle.
  const half = chord / 2
  const t = (off * off - half * half) / (2 * off)
  const radius = Math.hypot(half, t)
  // The bow is on the left when off > 0; the arc is the shorter one when the centre is on the other side.
  const height = Math.sign(t) !== Math.sign(off) || t === 0 ? radius - Math.abs(t) : radius + Math.abs(t)
  return Math.sign(off) * height
}

/** Where an edge's carrier (its line, or its circle) lies once pushed `d` to its left; null when a curve shrinks away. */
type Carrier = { line: [Vec2, Vec2] } | { circle: { center: Vec2; radius: number }; sign: number }

function pushed(edge: Curve, d: number): { a: Vec2; b: Vec2; carrier: Carrier } | null {
  const arc = arcOf(edge)
  if (!arc) {
    const n = leftOf(edge.a, edge.b)
    const a = add(edge.a, scale(n, d))
    const b = add(edge.b, scale(n, d))
    return { a, b, carrier: { line: [a, b] } }
  }
  // A curve turning left (sweep > 0) has its left side outward: its circle grows by d.
  const sign = Math.sign(arc.sweep)
  const radius = arc.radius + sign * d
  if (radius <= SAME) return null
  const k = radius / arc.radius
  const from = (p: Vec2) => add(arc.center, scale(sub(p, arc.center), k))
  return { a: from(edge.a), b: from(edge.b), carrier: { circle: { center: arc.center, radius }, sign } }
}

/** Where two pushed edges meet: the one shared end, or where their carriers cross nearest the ends; null when they do not. */
function meet(first: { b: Vec2; carrier: Carrier }, second: { a: Vec2; carrier: Carrier }): Vec2 | null {
  if (distance(first.b, second.a) <= SAME) return first.b
  const near = middle(first.b, second.a)
  const p = first.carrier
  const q = second.carrier
  let points: Vec2[] = []
  if ('line' in p && 'line' in q) {
    const [a, b] = p.line
    const [c, e] = q.line
    const r = sub(b, a)
    const s = sub(e, c)
    const denominator = r.x * s.z - r.z * s.x
    if (Math.abs(denominator) <= 1e-12) return null
    const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / denominator
    points = [add(a, scale(r, t))]
  } else if ('line' in p && 'circle' in q) points = lineCircle(p.line[0], p.line[1], q.circle)
  else if ('circle' in p && 'line' in q) points = lineCircle(q.line[0], q.line[1], p.circle)
  else if ('circle' in p && 'circle' in q) points = circleCircle(p.circle, q.circle)
  if (points.length === 0) return null
  return points.reduce((best, point) => (distance(point, near) < distance(best, near) ? point : best))
}

/** The bulge of the stretch of a pushed curve's circle from `from` to `to`, turning its own way; null past a half circle. */
function bulgeOn(carrier: Carrier, from: Vec2, to: Vec2): number | null {
  if (!('circle' in carrier)) return 0
  const { center, radius } = carrier.circle
  const start = Math.atan2(from.z - center.z, from.x - center.x)
  const end = Math.atan2(to.z - center.z, to.x - center.x)
  const sweep = carrier.sign > 0 ? wrap(end - start) : -wrap(start - end)
  if (Math.abs(sweep) > Math.PI + 1e-9) return null
  return Math.sign(sweep) * 2 * radius * Math.sin(Math.abs(sweep) / 4) ** 2
}

/**
 * The outline or line pushed `d` metres to its left (negative: to its right; one per edge, or one for all), each straight edge along its normal and
 * each curve onto the circle beside it, its corners met where the pushed edges cross; an open line's ends are pushed
 * square. Null when it does not fit (SPEC v48 rule 13): a curve shrinking to nothing, an edge turned back on itself, two
 * edges that no longer meet, or a closed outline that crosses itself.
 */
export function offsetPath(outline: Outline, closed: boolean, d: number | readonly number[]): Outline | null {
  const count = edgeCount(outline, closed)
  if (count < 1) return null
  const by = (i: number) => (typeof d === 'number' ? d : (d[i] ?? 0))
  if (Array.from({ length: count }, (_, i) => by(i)).every((v) => v === 0)) return { nodes: outline.nodes.map((p) => ({ ...p })), bulges: [...outline.bulges] }
  const edges = Array.from({ length: count }, (_, i) => edgeAt(outline, closed, i))
  const moved = edges.map((edge, i) => pushed(edge, by(i)))
  if (moved.some((m) => m === null)) return null
  const ok = moved as NonNullable<(typeof moved)[number]>[]
  // corners[i]: where edge i starts.
  const corners: Vec2[] = []
  for (let i = 0; i < count; i++) {
    if (!closed && i === 0) {
      corners.push(ok[0].a)
      continue
    }
    const corner = meet(ok[(i - 1 + count) % count], ok[i])
    if (!corner) return null
    corners.push(corner)
  }
  const nodes = closed ? corners : [...corners, ok[count - 1].b]
  const bulges: number[] = []
  for (let i = 0; i < count; i++) {
    const from = nodes[i]
    const to = nodes[closed ? (i + 1) % count : i + 1]
    const bulge = bulgeOn(ok[i].carrier, from, to)
    if (bulge === null) return null
    // An edge turned back: a straight one runs the other way, a curve's middle lies on the far side of its centre.
    const edge = edges[i]
    if (!arcOf(edge)) {
      if (dot(sub(to, from), sub(edge.b, edge.a)) <= 0) return null
    } else {
      const arc = arcOf(edge)!
      const was = sub(middle(edge.a, edge.b), arc.center)
      const now = sub(middle(from, to), arc.center)
      if (distance(from, to) > SAME && dot(was, now) < 0 && Math.abs(arc.sweep) < Math.PI - 1e-6) return null
    }
    bulges.push(bulge)
  }
  if (closed && !isSimpleOutline(nodes, bulges)) return null
  return { nodes, bulges }
}

/** A closed outline's signed area, its curves sampled: the sign tells which side of it is inside. */
export function outlineArea(outline: Outline): number {
  const ring = sampleOutline(outline.nodes, outline.bulges)
  let sum = 0
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    sum += p.x * q.z - q.x * p.z
  })
  return sum / 2
}

/**
 * A closed outline pulled in by `inset` metres (negative: pushed out), its side found from its winding: with the left
 * normal (z, -x), a positive area has its left side outside.
 */
export function insetOutline(outline: Outline, inset: number): Outline | null {
  if (inset === 0) return offsetPath(outline, true, 0)
  return offsetPath(outline, true, outlineArea(outline) > 0 ? -inset : inset)
}

/**
 * v48 (SPEC v48 rule 12): a floor as it is drawn alone, as points and curved edges: its stored points with Smooth points
 * worked out, its corners rounded by its Roundness as roundFloor rounds them, each rounded corner a curved edge between
 * the two points its arc meets the sides at. Not flushed to walls and not fused with the floors beside it. A corner whose
 * arc reaches past its own two edges is kept as the sampled ring (every point a node, every edge straight).
 */
export function floorAlone(doc: HouseDoc, floor: FloorShape): Outline {
  const resolved = resolvedFloor(floor)
  const exact: Outline = { nodes: resolved.nodes.map((p) => ({ ...p })), bulges: resolved.nodes.map((_, i) => resolved.bulges[i] ?? 0) }
  if (!(roundnessOf(floor) > 0)) return exact
  const { ring, arcs } = roundFloorDetail(doc, floor, floorOutline(floor))
  if (arcs.length === 0) return exact
  const n = exact.nodes.length
  const sampled: Outline = { nodes: ring.map((p) => ({ ...p })), bulges: ring.map(() => 0) }
  // Each rounded corner: the node it is, where its arc starts on the edge before and ends on the edge after, its bend.
  const cut = new Map<number, { start: Vec2; end: Vec2; bulge: number }>()
  for (const arc of arcs) {
    const k = exact.nodes.findIndex((p) => distance(p, arc.at) <= SAME)
    if (k < 0 || arc.arc.length < 2) return sampled
    const start = arc.arc[0]
    const end = arc.arc[arc.arc.length - 1]
    const before = edgeAt(exact, true, (k - 1 + n) % n)
    const after = edgeAt(exact, true, k)
    const onBefore = distance(pointOn(before, start), start) <= 1e-6
    const onAfter = distance(pointOn(after, end), end) <= 1e-6
    if (!onBefore || !onAfter) return sampled
    const mid = arc.arc[Math.floor(arc.arc.length / 2)]
    cut.set(k, { start, end, bulge: arc.arc.length > 2 ? bulgeThrough(start, mid, end) : 0 })
  }
  const nodes: Vec2[] = []
  const bulges: number[] = []
  for (let i = 0; i < n; i++) {
    const corner = cut.get(i)
    const edge = edgeAt(exact, true, i)
    const from = corner?.end ?? edge.a
    const next = cut.get((i + 1) % n)
    const to = next?.start ?? edge.b
    if (corner) {
      nodes.push({ ...corner.start })
      bulges.push(corner.bulge)
    }
    nodes.push({ ...from })
    bulges.push(arcOf(edge) ? subBulge(edge, closestAlong(edge, from), closestAlong(edge, to)) : 0)
  }
  // A side the arcs used up whole leaves two points on one another.
  const kept = nodes.map((p, i) => ({ p, b: bulges[i] })).filter(({ p }, i, all) => distance(p, all[(i + 1) % all.length].p) > SAME)
  const result = { nodes: kept.map(({ p }) => p), bulges: kept.map(({ b }) => b) }
  return isSimpleOutline(result.nodes, result.bulges) ? result : sampled
}

/** The point of the curve closest to p. */
function pointOn(curve: Curve, p: Vec2): Vec2 {
  const along = closestAlong(curve, p)
  const arc = arcOf(curve)
  if (!arc) {
    const length = distance(curve.a, curve.b) || 1
    return add(curve.a, scale(sub(curve.b, curve.a), along / length))
  }
  const angle = arc.startAngle + (arc.sweep * along) / arc.length
  return { x: arc.center.x + arc.radius * Math.cos(angle), z: arc.center.z + arc.radius * Math.sin(angle) }
}

/** Every coordinate and bulge to a micrometre, so a follower worked out again from the same source is the same text. */
export function tidyOutline(outline: Outline): Outline {
  const t = (v: number) => Math.round(v * 1e6) / 1e6 + 0
  return { nodes: outline.nodes.map((p) => ({ x: t(p.x), z: t(p.z) })), bulges: outline.bulges.map(t) }
}
