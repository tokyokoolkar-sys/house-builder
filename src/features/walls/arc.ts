// A wall's curve: a circular arc from a to b whose signed sagitta is `bulge`
// (positive bows toward the chord's left side), or a straight segment at 0.
import { distance, pointAlong } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import * as line from './planar'
import { samePoint, TOLERANCE } from './planar'

export type Curve = Pick<Wall, 'a' | 'b' | 'bulge'>

export interface Arc {
  center: Vec2
  radius: number
  /** atan2(z - center.z, x - center.x) at a */
  startAngle: number
  /** startAngle + sweep, not wrapped */
  endAngle: number
  /** radians from a to b; its sign is the bulge's */
  sweep: number
  length: number
}

/** longest sampled segment, and widest sampled angle */
const SAMPLE_LENGTH = 0.1
const SAMPLE_SWEEP = (3 * Math.PI) / 180
/** A second meeting this close to an end that already meets is the same touch, seen through float noise. */
const NEAR_END = 0.01
const TURN = 2 * Math.PI

/** Radians in [0, 2π). */
const wrap = (angle: number) => ((angle % TURN) + TURN) % TURN

/** The circle of a curved wall; null for a straight one, which never goes through circle maths. */
export function arcOf({ a, b, bulge }: Curve): Arc | null {
  const chord = distance(a, b)
  const height = Math.abs(bulge)
  if (height <= TOLERANCE || chord <= TOLERANCE) return null
  const sign = Math.sign(bulge)
  const radius = (chord * chord) / (8 * height) + height / 2
  const sweep = sign * 4 * Math.atan((2 * height) / chord)
  // The chord's left normal; the centre lies on the far side of the chord from the bow.
  const left = { x: (b.z - a.z) / chord, z: -(b.x - a.x) / chord }
  const back = sign * (radius - height)
  const center = { x: (a.x + b.x) / 2 - left.x * back, z: (a.z + b.z) / 2 - left.z * back }
  const startAngle = Math.atan2(a.z - center.z, a.x - center.x)
  return { center, radius, startAngle, endAngle: startAngle + sweep, sweep, length: radius * Math.abs(sweep) }
}

export const arcLength = (curve: Curve): number => arcOf(curve)?.length ?? distance(curve.a, curve.b)

const onCircle = ({ center, radius }: Arc, angle: number): Vec2 => ({
  x: center.x + radius * Math.cos(angle),
  z: center.z + radius * Math.sin(angle),
})

const angleAt = (arc: Arc, along: number) => arc.startAngle + (arc.sweep * along) / arc.length

/** The point `along` metres from a. Past either end it carries on along the line or circle. */
export function pointAt(curve: Curve, along: number): Vec2 {
  const arc = arcOf(curve)
  return arc ? onCircle(arc, angleAt(arc, along)) : pointAlong(curve.a, curve.b, along)
}

/** Unit vector in the a→b sense; zero for a zero-length wall. */
export function tangentAt(curve: Curve, along: number): Vec2 {
  const arc = arcOf(curve)
  if (!arc) {
    const length = distance(curve.a, curve.b) || 1
    return { x: (curve.b.x - curve.a.x) / length + 0, z: (curve.b.z - curve.a.z) / length + 0 }
  }
  const angle = angleAt(arc, along)
  const sign = Math.sign(arc.sweep)
  return { x: -sign * Math.sin(angle) + 0, z: sign * Math.cos(angle) + 0 }
}

/** Unit vector out of the wall's left side at that point. */
export function leftNormalAt(curve: Curve, along: number): Vec2 {
  const { x, z } = tangentAt(curve, along)
  return { x: z + 0, z: -x + 0 }
}

/** Metres from a to the point of the curve closest to p. */
export function closestAlong(curve: Curve, p: Vec2): number {
  const arc = arcOf(curve)
  if (!arc) {
    const length = distance(curve.a, curve.b)
    if (length === 0) return 0
    return Math.min(length, Math.max(0, line.distanceAlong(curve.a, curve.b, p)))
  }
  const dx = p.x - arc.center.x
  const dz = p.z - arc.center.z
  // Every point is as close to the centre; any answer on the arc will do.
  if (Math.hypot(dx, dz) <= TOLERANCE) return arc.length / 2
  const swept = Math.abs(arc.sweep)
  const turned = wrap((Math.atan2(dz, dx) - arc.startAngle) * Math.sign(arc.sweep))
  if (turned <= swept) return arc.radius * turned
  // Outside the sweep: whichever end is the shorter way round.
  return turned - swept < TURN - turned ? arc.length : 0
}

/** How many equal segments a curve is drawn with. */
export function sampleCount(curve: Curve): number {
  const arc = arcOf(curve)
  if (!arc) return 1
  // The slack keeps an exact multiple, such as a half circle's 180°, from rounding up on float noise.
  const steps = (v: number) => Math.ceil(v - 1e-9)
  return Math.max(1, steps(arc.length / SAMPLE_LENGTH), steps(Math.abs(arc.sweep) / SAMPLE_SWEEP))
}

/** a..b as sampled points; the ends are exactly a and b. */
export function polyline(curve: Curve): Vec2[] {
  const count = sampleCount(curve)
  const length = arcLength(curve)
  const inner = Array.from({ length: count - 1 }, (_, i) => pointAt(curve, (length * (i + 1)) / count))
  return [{ ...curve.a }, ...inner, { ...curve.b }]
}

/** The bulge of the stretch between two arc lengths, which lies on the same circle. */
export function subBulge(curve: Curve, from: number, to: number): number {
  const arc = arcOf(curve)
  if (!arc) return 0
  const sweep = (Math.abs(arc.sweep) * (to - from)) / arc.length
  // r(1 - cos(Δ/2)), written so that a small Δ keeps its digits.
  return Math.sign(arc.sweep) * 2 * arc.radius * Math.sin(sweep / 4) ** 2
}

const onCurve = (curve: Curve, p: Vec2) => distance(pointAt(curve, closestAlong(curve, p)), p) <= TOLERANCE

/** The arc's midpoint, worked from the chord so that it stays exact on nearly flat pieces. */
function bowPoint({ a, b, bulge }: Curve): Vec2 {
  const chord = distance(a, b) || 1
  return {
    x: (a.x + b.x) / 2 + ((b.z - a.z) / chord) * bulge,
    z: (a.z + b.z) / 2 - ((b.x - a.x) / chord) * bulge,
  }
}

/** True when `other` is drawn on the circle of `arc`. */
function liesOn(arc: Arc, other: Curve): boolean {
  return [other.a, bowPoint(other), other.b].every(
    (p) => Math.abs(distance(arc.center, p) - arc.radius) <= TOLERANCE,
  )
}

function sameCircle(p: Curve, q: Curve): boolean {
  const first = arcOf(p)
  const second = arcOf(q)
  if (!first || !second) return false
  // Judged on the longer arc's circle, which float noise moves the least.
  return first.length >= second.length ? liesOn(first, q) : liesOn(second, p)
}

/** Rounds away the float noise of an intersection, so grid crossings stay on the grid. */
const clean = (v: number) => Math.round(v * 1e9) / 1e9 + 0

export type Circle = Pick<Arc, 'center' | 'radius'>

/** Where the endless line through a and b meets the circle. */
export function lineCircle(a: Vec2, b: Vec2, { center, radius }: Circle): Vec2[] {
  const length = distance(a, b)
  const ux = (b.x - a.x) / length
  const uz = (b.z - a.z) / length
  const toFoot = (center.x - a.x) * ux + (center.z - a.z) * uz
  const foot = { x: a.x + ux * toFoot, z: a.z + uz * toFoot }
  const away = distance(center, foot)
  if (away > radius + TOLERANCE) return []
  // Tangent: within tolerance there is one touch, not two points millimetres apart.
  if (away >= radius - TOLERANCE) return [foot]
  const half = Math.sqrt((radius - away) * (radius + away))
  return [-half, half].map((t) => ({ x: foot.x + ux * t, z: foot.z + uz * t }))
}

export function circleCircle(first: Circle, second: Circle): Vec2[] {
  const apart = distance(first.center, second.center)
  const outer = first.radius + second.radius
  const inner = Math.abs(first.radius - second.radius)
  if (apart <= TOLERANCE || apart > outer + TOLERANCE || apart < inner - TOLERANCE) return []
  const ux = (second.center.x - first.center.x) / apart
  const uz = (second.center.z - first.center.z) / apart
  const along = (first.radius ** 2 - second.radius ** 2 + apart ** 2) / (2 * apart)
  const point = (t: number, side: number) => ({
    x: first.center.x + ux * t - uz * side,
    z: first.center.z + uz * t + ux * side,
  })
  if (apart >= outer - TOLERANCE || apart <= inner + TOLERANCE) return [point(Math.sign(along) * first.radius, 0)]
  const half = Math.sqrt(Math.max(0, first.radius ** 2 - along ** 2))
  return [point(along, half), point(along, -half)]
}

/**
 * Every point that curves p and q have to be split at to meet only at ends: each
 * one's ends that lie on the other, and where they cross or touch. All of them
 * are on both curves. May repeat a point.
 */
export function meetingPoints(p: Curve, q: Curve): Vec2[] {
  const first = arcOf(p)
  const second = arcOf(q)
  if (!first && !second) return line.meetingPoints(p.a, p.b, q.a, q.b)

  const points = [q.a, q.b].filter((end) => onCurve(p, end))
  points.push(...[p.a, p.b].filter((end) => onCurve(q, end)))
  // Pieces of one circle meet only where one of them ends.
  if (sameCircle(p, q)) return points
  if ((!first && samePoint(p.a, p.b)) || (!second && samePoint(q.a, q.b))) return points

  const crossings =
    first && second ? circleCircle(first, second) : first ? lineCircle(q.a, q.b, first) : lineCircle(p.a, p.b, second!)
  const ends = [...points]
  for (const raw of crossings) {
    const point = { x: clean(raw.x), z: clean(raw.z) }
    if (!onCurve(p, point) || !onCurve(q, point)) continue
    if (ends.some((end) => distance(end, point) < NEAR_END)) continue
    points.push(point)
  }
  return points
}

/** `points` (all on the curve) in order from a to b, each only once. */
export function orderAlong(curve: Curve, points: readonly Vec2[]): Vec2[] {
  if (!arcOf(curve)) return line.orderAlong(curve.a, curve.b, points)
  const placed = points.map((point) => ({ point, along: closestAlong(curve, point) }))
  placed.sort((p, q) => p.along - q.along)
  return placed.filter((p, i) => i === 0 || p.along - placed[i - 1].along > TOLERANCE).map((p) => p.point)
}

/**
 * True when `others` together already run along all of the curve. Only straight
 * walls cover a straight one, and only arcs of the same circle cover an arc.
 */
export function isCovered(curve: Curve, others: readonly Curve[]): boolean {
  const arc = arcOf(curve)
  if (!arc) {
    return line.isCovered(
      curve.a,
      curve.b,
      others.filter((other) => !arcOf(other)),
    )
  }
  const sign = Math.sign(arc.sweep)
  const slack = TOLERANCE / arc.radius
  // Each other arc as a range of angle past this one's start, in this one's sense.
  const spans: [number, number][] = []
  for (const other of others) {
    if (!sameCircle(curve, other)) continue
    const from = wrap((Math.atan2(other.a.z - arc.center.z, other.a.x - arc.center.x) - arc.startAngle) * sign)
    const to = from + arcOf(other)!.sweep * sign
    // A range may straddle this arc's start from either side.
    for (const turn of [-TURN, 0, TURN]) spans.push([Math.min(from, to) + turn, Math.max(from, to) + turn])
  }
  let reached = 0
  for (const [from, to] of spans.sort(([p], [q]) => p - q)) {
    if (from > reached + slack) break
    reached = Math.max(reached, to)
  }
  return reached >= Math.abs(arc.sweep) - slack
}

export interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** The box around the curve, bow included. */
export function curveBounds(curve: Curve): Bounds {
  const points = [curve.a, curve.b]
  const arc = arcOf(curve)
  if (arc) {
    // An arc reaches furthest at an end or where it passes due east, south, west or north of its centre.
    for (const quarter of [0, 1, 2, 3]) {
      const angle = (quarter * Math.PI) / 2
      if (wrap((angle - arc.startAngle) * Math.sign(arc.sweep)) <= Math.abs(arc.sweep)) {
        points.push(onCircle(arc, angle))
      }
    }
  }
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** How far apart two boxes must be before their curves cannot meet: more than any slack two curves are said to meet within. */
const APART = 0.01

/**
 * Whether two curves may meet or run along each other, by the boxes round them alone: false only where they surely do not.
 * For a group of many walls that is asked at every step of the pointer where it may land (SPEC v57: a frame under 33.3 ms).
 */
export function mayMeet(p: Curve, q: Curve): boolean {
  // An arc of at most half a circle lies within its sagitta of its chord. Twice that leaves room for one that turns further.
  const reach = 2 * (Math.abs(p.bulge) + Math.abs(q.bulge)) + APART
  return (
    Math.min(p.a.x, p.b.x) - Math.max(q.a.x, q.b.x) <= reach &&
    Math.min(q.a.x, q.b.x) - Math.max(p.a.x, p.b.x) <= reach &&
    Math.min(p.a.z, p.b.z) - Math.max(q.a.z, q.b.z) <= reach &&
    Math.min(q.a.z, q.b.z) - Math.max(p.a.z, p.b.z) <= reach
  )
}

/** True when some stretch of the curve runs along one of these walls. */
export function liesAlong(curve: Pick<Wall, 'a' | 'b' | 'bulge'>, walls: readonly Wall[]): boolean {
  const points = orderAlong(curve, [curve.a, curve.b, ...walls.flatMap((wall) => meetingPoints(curve, wall))])
  return points.slice(1).some((b, i) => {
    const a = points[i]
    const bulge = subBulge(curve, closestAlong(curve, a), closestAlong(curve, b))
    return isCovered({ a, b, bulge }, walls)
  })
}

/**
 * The bulge of the arc that leaves `from` heading along `tangent` and ends at `to` (SPEC v19 rule 2): the circle
 * touches the tangent at `from` and passes through `to`. Null when the arc would turn more than 180° (`to` lies
 * behind the tangent); a straight run on along the tangent is 0. Its sign is the sign arcOf reads.
 */
export function tangentBulge(from: Vec2, tangent: Vec2, to: Vec2): number | null {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const chord = Math.hypot(dx, dz)
  if (chord <= TOLERANCE) return 0
  const cosine = (tangent.x * dx + tangent.z * dz) / chord
  if (cosine < -1e-9) return null
  // The angle between the tangent and the chord is half the arc's turn; the sagitta is chord/2 · tan(angle/2).
  const angle = Math.acos(Math.min(1, Math.max(-1, cosine)))
  const height = (chord / 2) * Math.tan(angle / 2)
  // The centre lies on the normal at `from`, on the side the chord bends toward (the sign of its dot with the chord).
  const towardCentre = -tangent.z * dx + tangent.x * dz
  return Math.sign(towardCentre) * height
}
