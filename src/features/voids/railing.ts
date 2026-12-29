// A void's railing, and v12 a stair hole's, as plain numbers: which stretches of its edges are open, and the posts, rail
// and glass along them. Pure, tested. v39 (SPEC v39 rule 8): along a void's curved edge the railing follows the arc.
import { STAIR_SPIRAL_STEP, WALL_THICKNESS } from '../../core/constants'
import { distance, pointAlong, pointInPolygon, signedArea } from '../../core/geometry'
import { levelIndex, stairRise, wallsOnLevel } from '../../core/levels'
import { isBent, stairArrival, stairDirection, stairFootprint, stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2, Void, Wall } from '../../core/types'
import { isHidden } from '../../core/lockFlags'
import { wallReach } from '../../core/wallFaces'
import { floorBulges, floorOutline } from '../floors/floorOutline'
import { edgeOf } from '../roofs/outline'
import { arcLength, arcOf, closestAlong, pointAt, subBulge, tangentAt, type Curve } from '../walls/arc'
import { SLAB_PROUD, slabTest, stairHoles } from '../floors/slab'
import { reachesAbove } from '../stairs/landing'
import { TOUCH } from '../stairs/stairFit'

export const POST_SIZE = 0.04
export const POST_GAP_MAX = 1.2
export const RAIL_WIDTH = 0.05
export const RAIL_HEIGHT = 0.04
export const GLASS_THICKNESS = 0.012
export const GLASS_BOTTOM = 0.1
export const GLASS_TOP = 0.95
/**
 * v39: a curved railing's straight pieces stand at most this far inside the arc at their middles (5 mm), and turn at
 * most RAIL_TURN each. Coarser than a wall's curve sampling: each piece is a mesh of its own, and at 3° a round void's
 * railing was 240 meshes, its draw calls taking a WebGL frame from 1.5 to 19 ms with three of them.
 */
export const RAIL_SAG = 0.005
export const RAIL_TURN = Math.PI / 12

/** a wall this close to an edge's line, and parallel to it, stands where the railing would */
const WALL_REACH = 0.1
/** the sine of the largest angle still taken as parallel */
const PARALLEL = 0.01
const SLACK = 1e-9

/**
 * A stretch of railing from one point to another: straight, or v39 along a void's curved edge, when it carries the
 * arc's bulge (walls/arc: positive bows to the left of a→b) and its ends lie on that arc.
 */
export type Run = [Vec2, Vec2] | [Vec2, Vec2, number]

/** The run as a curve: straight while it has no bulge. */
export const runCurve = (run: Run): Curve => ({ a: run[0], b: run[1], bulge: run[2] ?? 0 })

/**
 * The run as a curve with an arc, or null: a bulge too small for one (walls/planar TOLERANCE) is straight, as the slab
 * draws its edge. A short guarded stretch of a gently bowed edge carries such a bulge.
 */
const curvedRun = (run: Run): Curve | null => (run[2] && arcOf(runCurve(run)) ? runCurve(run) : null)

/** The stretches of one edge, in metres from `a`, that lie along some wall. */
function walled(a: Vec2, b: Vec2, walls: readonly Wall[]): [number, number][] {
  const length = distance(a, b)
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  return walls.flatMap((wall): [number, number][] => {
    // An arc is never parallel to a straight edge.
    if (wall.bulge !== 0) return []
    const long = distance(wall.a, wall.b)
    const w = { x: (wall.b.x - wall.a.x) / long, z: (wall.b.z - wall.a.z) / long }
    if (Math.abs(u.x * w.z - u.z * w.x) > PARALLEL) return []
    const share = (p: Vec2) => (p.x - a.x) * u.x + (p.z - a.z) * u.z
    const [s, t] = [share(wall.a), share(wall.b)]
    const from = Math.max(0, Math.min(s, t))
    const to = Math.min(length, Math.max(s, t))
    if (to <= from) return []
    const off = (p: Vec2) => Math.abs((p.x - wall.a.x) * w.z - (p.z - wall.a.z) * w.x)
    const far = Math.max(off(pointAlong(a, b, from)), off(pointAlong(a, b, to)))
    return far <= WALL_REACH + SLACK ? [[from, to]] : []
  })
}

/** The parts of the straight edge a→b that no wall runs along. */
function edgeRuns(a: Vec2, b: Vec2, walls: readonly Wall[]): Run[] {
  const length = distance(a, b)
  const covered = walled(a, b, walls).sort((p, q) => p[0] - q[0])
  const open: Run[] = []
  let done = 0
  // The edge's own end closes the last gap.
  for (const [from, to] of [...covered, [length, length]]) {
    // A leftover shorter than a post holds no railing.
    if (from - done > POST_SIZE) {
      open.push([done === 0 ? a : pointAlong(a, b, done), from === length ? b : pointAlong(a, b, from)])
    }
    done = Math.max(done, to)
  }
  return open
}

/** Every part of the void's edges that no wall runs along, each in its edge's direction. */
export function railingRuns(nodes: readonly Vec2[], walls: readonly Wall[]): Run[] {
  return nodes.flatMap((a, i) => edgeRuns(a, nodes[(i + 1) % nodes.length], walls))
}

/** the sine of the widest angle between a curved edge and a curved wall still taken as running along it */
const ARC_PARALLEL = 0.1

/** The stretch [from, to] metres along `curve` as a run: the curve itself when it is the whole of it. */
function subRun(curve: Curve, from: number, to: number, length = arcLength(curve)): Run {
  if (from <= 0 && to >= length) return curve.bulge === 0 ? [curve.a, curve.b] : [curve.a, curve.b, curve.bulge]
  const a = from <= 0 ? curve.a : pointAt(curve, from)
  const b = to >= length ? curve.b : pointAt(curve, to)
  return curve.bulge === 0 ? [a, b] : [a, b, subBulge(curve, from, to)]
}

/**
 * v39 (SPEC v39 rule 8): the parts of a curved edge that no curved wall of the level runs along: a wall runs along it
 * where the edge passes within WALL_REACH of the wall's own arc, near parallel to it. A straight wall never does.
 */
function arcRuns(curve: Curve, walls: readonly Wall[]): Run[] {
  const length = arcLength(curve)
  const arcs = walls.filter((wall) => arcOf(wall) !== null)
  const along = (t: number) => {
    const p = pointAt(curve, t)
    const u = tangentAt(curve, t)
    return arcs.some((wall) => {
      const s = closestAlong(wall, p)
      const q = pointAt(wall, s)
      if (distance(p, q) > WALL_REACH + SLACK) return false
      const w = tangentAt(wall, s)
      // Beside the wall, not past its end: from a point within its span the nearest is square to it, as a straight
      // edge's cut stops at a straight wall's end (walled); past the end the nearest is the end, off along the tangent.
      if (Math.abs((p.x - q.x) * w.x + (p.z - q.z) * w.z) > 1e-6) return false
      return Math.abs(u.x * w.z - u.z * w.x) <= ARC_PARALLEL
    })
  }
  return stretches(length, (t) => !along(t))
    .filter(([from, to]) => to - from > POST_SIZE)
    .map(([from, to]) => subRun(curve, from, to, length))
}

/** how far past the edge the floor is looked for: past a wall the void runs along (slabHoles), and a little more */
const beyondWalls = (walls: readonly Wall[]) => Math.max(WALL_THICKNESS / 2, ...walls.map(wallReach)) + SLAB_PROUD + 0.03
/** just past the edge, where another hole would already have begun */
const NEAR = 0.005
/** the step a run is walked in to find where floor starts and stops; each change is then halved down to 0.1 mm */
const WALK = 0.05

/**
 * The parts of a run with floor on its far side: a railing guards a drop, so none stands where the
 * edge meets another void, a stair hole, or the open air past the rooms. v39: a curved run is walked along its arc,
 * looking out square to it at each point, and its parts lie on the same circle.
 */
export function guarded(
  run: Run,
  inside: readonly Vec2[],
  floor: (p: Vec2) => boolean,
  open: (p: Vec2) => boolean = () => false,
  beyond = beyondWalls([]),
): Run[] {
  const curve = runCurve(run)
  const length = arcLength(curve)
  // Away from the void, by its winding: with positive signedArea the inside lies along the tangent's left turn n.
  const way = -Math.sign(signedArea(inside))
  const floored = (t: number) => {
    const p = pointAt(curve, t)
    const u = tangentAt(curve, t)
    const at = (d: number) => ({ x: p.x - way * u.z * d, z: p.z + way * u.x * d })
    // Right past the edge no other hole may start (a void however thin, a stair hole), and
    // further out, past any wall the void runs along, there must be floor.
    return !open(at(NEAR)) && floor(at(beyond))
  }
  return stretches(length, floored)
    .filter(([s, t]) => t - s > POST_SIZE)
    .map(([s, t]) => subRun(curve, s, t, length))
}

/** The stretches of [0, length] where `on` holds: walked in WALK steps, each change halved down to 0.1 mm. */
function stretches(length: number, holds: (t: number) => boolean): [number, number][] {
  const steps = Math.max(1, Math.ceil(length / WALK))
  const parts: [number, number][] = []
  let from: number | null = holds(0) ? 0 : null
  for (let i = 1; i <= steps; i++) {
    const t = (length * i) / steps
    const on = holds(t)
    if (on === (from !== null)) continue
    // Halve the step down to where it changes.
    let [low, high] = [(length * (i - 1)) / steps, t]
    while (high - low > 1e-4) {
      const half = (low + high) / 2
      if (holds(half) === on) high = half
      else low = half
    }
    if (on) from = high
    else if (from !== null) {
      parts.push([from, low])
      from = null
    }
  }
  if (from !== null) parts.push([from, length])
  return parts
}

/**
 * v48 (SPEC v48 rules 18, 19): the parts of one edge of an outline that no wall runs along, a curved edge along its arc
 * (as voidRuns reads a void's edges, with nothing else asked of the floor beside it).
 */
export const curveRuns = (edge: Curve, walls: readonly Wall[]): Run[] => (edge.bulge === 0 ? edgeRuns(edge.a, edge.b, walls) : arcRuns(edge, walls))

/** v57 (SPEC v57 rule 8): the railing of one that waits to be placed, all round it but along the walls that come with it. */
export function heldRuns(shape: Void, walls: readonly Wall[]): Run[] {
  if (!shape.railing) return []
  const bulges = floorBulges(shape)
  return shape.nodes.flatMap((a, i) => curveRuns({ a, b: shape.nodes[(i + 1) % shape.nodes.length], bulge: bulges[i] }, walls))
}

/** Where this void's railing runs: none while it is off. A tall wall rising into the level counts. */
export function voidRuns(doc: HouseDoc, shape: Void): Run[] {
  if (!shape.railing) return []
  const floor = slabTest(doc, shape.levelId)
  // v39: another void by its curved outline.
  const others = [...stairHoles(doc, shape.levelId), ...Object.values(doc.voids).filter((v) => v.levelId === shape.levelId && v.id !== shape.id).map((v) => floorOutline(v))]
  const open = (p: Vec2) => others.some((hole) => pointInPolygon(p, hole))
  const walls = wallsOnLevel(doc, shape.levelId)
  // v12: past the thickest wall the void could run along.
  const index = doc.levels.findIndex((level) => level.id === shape.levelId)
  const below = index > 0 ? wallsOnLevel(doc, doc.levels[index - 1].id) : []
  const beyond = beyondWalls([...walls, ...below])
  // v39: edge by edge, a curved one along its arc; the winding read from the outline with its curves.
  const outline = floorOutline(shape)
  const bulges = floorBulges(shape)
  return shape.nodes.flatMap((_, i) => {
    const edge = edgeOf(shape.nodes, bulges, i)
    const runs = edge.bulge === 0 ? edgeRuns(edge.a, edge.b, walls) : arcRuns(edge, walls)
    return runs.flatMap((run) => guarded(run, outline, floor, open, beyond))
  })
}

/** closer than this, a point lies on an edge */
const ON_EDGE = 1e-6

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** True when the run lies on one of these edges. */
const onEdges = ([a, b]: Run, edges: readonly [Vec2, Vec2][]) =>
  edges.some(([p, q]) => distanceToSegment(a, p, q) < ON_EDGE && distanceToSegment(b, p, q) < ON_EDGE)

/**
 * v12: where the railing round a stair's hole runs, on the level above: none while it is off, nor for a stair with
 * no level above. As a void's railing, except along the edge where one arrives (the head of the last flight; a
 * spiral's last tread).
 */
export function stairRuns(stored: HouseDoc, stair: Stair): Run[] {
  // v55 (SPEC v55 rule 31): one an arrow holds is stored as it was; the floor is open where it is held, not where it stood.
  const doc = stored.stairs[stair.id] === stair ? stored : { ...stored, stairs: { ...stored.stairs, [stair.id]: stair } }
  // v13: a stair that ends short of the floor above cuts no hole, so it has no railing either.
  if (!stair.railing || !reachesAbove(doc, stair)) return []
  const above = doc.levels[levelIndex(doc, stair.levelId) + 1]
  if (!above) return []
  const climb = stairRise(doc, stair)
  const nodes = stairFootprint(stair, climb)
  const arrival = stairArrival(stair, climb)
  const floor = slabTest(doc, above.id)
  const others = [
    ...Object.values(doc.stairs)
      .filter((other) => other.levelId === stair.levelId && other.id !== stair.id && reachesAbove(doc, other))
      .map((other) => stairFootprint(other, stairRise(doc, other))),
    ...Object.values(doc.voids)
      .filter((v) => v.levelId === above.id)
      .map((v) => floorOutline(v)),
  ]
  const open = (p: Vec2) => others.some((hole) => pointInPolygon(p, hole))
  const walls = wallsOnLevel(doc, above.id)
  const beyond = beyondWalls([...walls, ...wallsOnLevel(doc, stair.levelId)])
  // v25 (V25): a stair standing on the level above takes the stretch of the hole's edge along its foot, so no
  // railing crosses where one steps onto it; the rest of the hole keeps its railing, even under that stair.
  // v26: a spiral, which has no flight, takes the stretch under its first tread instead.
  const upstairs = Object.values(doc.stairs).filter((other) => other.levelId === above.id && !isHidden(doc, 'stair', other))
  const feet = upstairs.flatMap((other) => stairFoot(other, stairRise(doc, other)))
  const treads = upstairs.flatMap((other) => firstTread(other, stairRise(doc, other)))
  // v55 (SPEC v55 rules 5 and 6): with `bends` the arrival can be a part of a longer edge, where the outline took floor in.
  // A part beside the head may reach a touch past it, and the edge of the hole with it.
  const heads = isBent(stair) ? arrival : []
  return railingRuns(nodes, walls)
    .filter((run) => !onEdges(run, arrival))
    .flatMap((run) => guarded(run, nodes, floor, open, beyond))
    .flatMap((run) => offFeet(run, feet))
    .flatMap((run) => offFeet(run, heads, TOUCH + ON_EDGE))
    .flatMap((run) => offTreads(run, treads))
}

/** Within this of a foot edge's line, a run lies along it. */
const ON_LINE = 0.01

/** The first step's front edge, across the first flight's width; none for a spiral, which has no flight. */
function stairFoot(stair: Stair, height: number): [Vec2, Vec2][] {
  const plan = stairPlan(stair, height)
  const first = plan.flights[0]
  if (!first) return []
  const half = plan.width / 2
  return [[stairPoint(stair, { f: first.at.f, s: first.at.s - half }), stairPoint(stair, { f: first.at.f, s: first.at.s + half })]]
}

/** The parts of a run left once every foot edge lying along it, `near` its line, is taken out; parts shorter than a post are dropped. */
export function offFeet(run: Run, feet: readonly [Vec2, Vec2][], near = ON_LINE): Run[] {
  const [a, b] = run
  const length = distance(a, b)
  if (length === 0 || feet.length === 0) return [run]
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const along = (p: Vec2) => (p.x - a.x) * u.x + (p.z - a.z) * u.z
  const off = (p: Vec2) => Math.abs((p.x - a.x) * u.z - (p.z - a.z) * u.x)
  // The stretches of the run each foot covers, as [from, to] along it.
  const taken = feet
    .filter(([p, q]) => off(p) <= near && off(q) <= near)
    .map(([p, q]): [number, number] => [Math.min(along(p), along(q)), Math.max(along(p), along(q))])
    .filter(([s, t]) => t > 0 && s < length)
    .sort((p, q) => p[0] - q[0])
  return without(run, taken)
}

/** The parts of a run left once these stretches of it ([from, to] along it, in order) are taken out; parts shorter than a post are dropped. */
function without(run: Run, taken: readonly [number, number][]): Run[] {
  if (taken.length === 0) return [run]
  const [a, b] = run
  const length = distance(a, b)
  const parts: [number, number][] = []
  let from = 0
  for (const [s, t] of taken) {
    if (s > from) parts.push([from, s])
    from = Math.max(from, t)
  }
  if (from < length) parts.push([from, length])
  return parts
    .filter(([s, t]) => t - s > POST_SIZE)
    .map(([s, t]): Run => [s <= 0 ? a : pointAlong(a, b, s), t >= length ? b : pointAlong(a, b, t)])
}

/**
 * v26: a spiral's first tread on plan, as SpiralParts draws it: the ring between the post and the outer radius, over
 * STAIR_SPIRAL_STEP centred on the tread's angle, in the stair's own frame (f the way it faces, s to its right).
 */
interface Tread {
  stair: Pick<Stair, 'at' | 'dir'>
  post: number
  radius: number
  angle: number
}

/** A spiral's first tread; none for a stair with flights, whose foot edge stairFoot gives. */
function firstTread(stair: Stair, height: number): Tread[] {
  const spiral = stairPlan(stair, height).spiral
  const first = spiral?.treads[0]
  return spiral && first ? [{ stair, post: spiral.post, radius: spiral.radius, angle: first.angle }] : []
}

/** The ts along a line p0 + u t (u a unit step) where |p| <= r, or null where it never comes that close. */
function withinCircle(p0: { f: number; s: number }, u: { f: number; s: number }, r: number): [number, number] | null {
  const b = p0.f * u.f + p0.s * u.s
  const c = p0.f * p0.f + p0.s * p0.s - r * r
  const d = b * b - c
  if (d <= 0) return null
  return [-b - Math.sqrt(d), -b + Math.sqrt(d)]
}

/** The ts where g0 + g1 t >= 0. */
function nonNegative(g0: number, g1: number): [number, number] | null {
  if (Math.abs(g1) < 1e-12) return g0 >= 0 ? [-Infinity, Infinity] : null
  const t = -g0 / g1
  return g1 > 0 ? [t, Infinity] : [-Infinity, t]
}

/** The stretch of a run, [from, to] along it, that lies under this tread (the ring sector is convex but for its post). */
function underTread(run: Run, tread: Tread): [number, number][] {
  const [a, b] = run
  const length = distance(a, b)
  // Into the stair's frame: a turn, so the run stays a straight line at the same speed.
  const along = stairDirection(tread.stair.dir)
  const right = { x: -along.z, z: along.x }
  const local = (p: Vec2) => {
    const d = { x: p.x - tread.stair.at.x, z: p.z - tread.stair.at.z }
    return { f: d.x * along.x + d.z * along.z, s: d.x * right.x + d.z * right.z }
  }
  const p0 = local(a)
  const p1 = local(b)
  const u = { f: (p1.f - p0.f) / length, s: (p1.s - p0.s) / length }
  const half = STAIR_SPIRAL_STEP / 2
  // Inside the wedge: left of its first side and right of its second (the angle grows from +f towards +s).
  const [c1, s1] = [Math.cos(tread.angle - half), Math.sin(tread.angle - half)]
  const [c2, s2] = [Math.cos(tread.angle + half), Math.sin(tread.angle + half)]
  const limits = [
    withinCircle(p0, u, tread.radius),
    nonNegative(c1 * p0.s - s1 * p0.f, c1 * u.s - s1 * u.f),
    nonNegative(p0.f * s2 - p0.s * c2, u.f * s2 - u.s * c2),
  ]
  let [from, to] = [0, length]
  for (const limit of limits) {
    if (!limit) return []
    ;[from, to] = [Math.max(from, limit[0]), Math.min(to, limit[1])]
  }
  if (to <= from) return []
  // Less the post, which the tread does not cover.
  const post = withinCircle(p0, u, tread.post)
  if (!post || post[1] <= from || post[0] >= to) return [[from, to]]
  return ([[from, post[0]], [post[1], to]] as [number, number][]).filter(([s, t]) => t > s)
}

/** v26: the parts of a run left once the stretches under each spiral's first tread upstairs are taken out. */
function offTreads(run: Run, treads: readonly Tread[]): Run[] {
  if (treads.length === 0 || distance(run[0], run[1]) === 0) return [run]
  const taken = treads.flatMap((tread) => underTread(run, tread)).sort((p, q) => p[0] - q[0])
  return without(run, taken)
}

/** A box lying along a run: its middle, its length, and the turn about y that points it there. */
export interface Bar {
  at: Vec2
  length: number
  turn: number
}

export interface RailingParts {
  /** each square post, turned with the run it stands in */
  posts: Omit<Bar, 'length'>[]
  rails: Bar[]
  panels: Bar[]
}

const spot = (p: Vec2) => `${p.x.toFixed(4)},${p.z.toFixed(4)}`

/** The turn about y that points a box along u, as a straight run's: atan2(a.z - b.z, b.x - a.x). */
const turnAlong = (u: Vec2) => Math.atan2(-u.z, u.x)

/** v39: the fewest equal steps that keep a curved run within RAIL_SAG of its arc and turning at most RAIL_TURN each. */
function railSteps(curve: Curve): number {
  const arc = arcOf(curve)
  if (!arc) return 1
  const most = Math.min(RAIL_TURN, 2 * Math.acos(Math.max(-1, 1 - RAIL_SAG / arc.radius)))
  return Math.max(1, Math.ceil(Math.abs(arc.sweep) / most - SLACK))
}

/**
 * v39: a curved run in equal steps (railSteps), a whole number of them in each bay between posts; the bays as a
 * straight run's, at most POST_GAP_MAX along the arc.
 */
function arcSteps(curve: Curve): { points: Vec2[]; bays: number; perBay: number } {
  const length = arcLength(curve)
  const bays = Math.max(1, Math.ceil(length / POST_GAP_MAX - SLACK))
  const perBay = Math.ceil(railSteps(curve) / bays)
  const count = bays * perBay
  const points = Array.from({ length: count + 1 }, (_, j) => (j === 0 ? curve.a : j === count ? curve.b : pointAt(curve, (length * j) / count)))
  return { points, bays, perBay }
}

/** v39 (SPEC v39 rule 9): the straight pieces a run is drawn in: itself, or a curved run's steps along its arc. */
export function runPieces(run: Run): Run[] {
  const curve = curvedRun(run)
  if (!curve) return [[run[0], run[1]]]
  const { points } = arcSteps(curve)
  return points.slice(1).map((q, j): Run => [points[j], q])
}

/**
 * v39 (SPEC v39 rule 8): a curved run's posts at its bays' ends along the arc, each turned to it; its rail in the
 * arc's steps, each lengthened at a joint by just what closes the joint's outer side (half the rail's width times
 * tan of half the turn there) and by half the width at the run's ends, as a straight rail; its glass in the same steps,
 * the post's width left at each post.
 */
function arcParts(curve: Curve, posts: Map<string, Omit<Bar, 'length'>>, rails: Bar[], panels: Bar[]): void {
  const { points, bays, perBay } = arcSteps(curve)
  const count = bays * perBay
  const length = arcLength(curve)
  const joint = (RAIL_WIDTH / 2) * Math.tan(Math.abs(arcOf(curve)!.sweep) / count / 2)
  for (let k = 0; k <= bays; k++) {
    const t = (length * k * perBay) / count
    posts.set(spot(points[k * perBay]), { at: points[k * perBay], turn: turnAlong(tangentAt(curve, t)) })
  }
  for (let j = 0; j < count; j++) {
    const [p, q] = [points[j], points[j + 1]]
    const chord = distance(p, q)
    const u = { x: (q.x - p.x) / chord, z: (q.z - p.z) / chord }
    const turn = turnAlong(u)
    // A piece from `back` before p to `ahead` past q, its middle placed to match.
    const piece = (back: number, ahead: number): Bar => {
      const shift = (ahead - back) / 2
      return { at: { x: (p.x + q.x) / 2 + u.x * shift, z: (p.z + q.z) / 2 + u.z * shift }, length: chord + back + ahead, turn }
    }
    rails.push(piece(j === 0 ? RAIL_WIDTH / 2 : joint, j === count - 1 ? RAIL_WIDTH / 2 : joint))
    const glass = piece(j % perBay === 0 ? -POST_SIZE / 2 : 0, j % perBay === perBay - 1 ? -POST_SIZE / 2 : 0)
    if (glass.length > 0) panels.push(glass)
  }
}

export function railingParts(runs: readonly Run[]): RailingParts {
  const posts = new Map<string, Omit<Bar, 'length'>>()
  const rails: Bar[] = []
  const panels: Bar[] = []
  for (const run of runs) {
    const curve = curvedRun(run)
    if (curve) {
      arcParts(curve, posts, rails, panels)
      continue
    }
    const [a, b] = run
    const length = distance(a, b)
    const turn = Math.atan2(a.z - b.z, b.x - a.x)
    const bays = Math.max(1, Math.ceil(length / POST_GAP_MAX - SLACK))
    const bay = length / bays
    for (let i = 0; i <= bays; i++) {
      const at = pointAlong(a, b, bay * i)
      posts.set(spot(at), { at, turn })
    }
    for (let i = 0; i < bays; i++) {
      if (bay > POST_SIZE) panels.push({ at: pointAlong(a, b, bay * (i + 0.5)), length: bay - POST_SIZE, turn })
    }
    rails.push({ at: pointAlong(a, b, length / 2), length: length + RAIL_WIDTH, turn })
  }
  return { posts: [...posts.values()], rails, panels }
}
