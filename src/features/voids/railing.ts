// A void's railing, and v12 a stair hole's, as plain numbers: which stretches of its edges are open, and the posts, rail
// and glass along them. Pure, tested.
import { STAIR_SPIRAL_STEP, WALL_THICKNESS } from '../../core/constants'
import { distance, pointAlong, pointInPolygon, signedArea } from '../../core/geometry'
import { levelIndex, stairRise, wallsOnLevel } from '../../core/levels'
import { stairArrival, stairDirection, stairFootprint, stairPlan, stairPoint } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2, Void, Wall } from '../../core/types'
import { isHidden } from '../../core/lockFlags'
import { wallReach } from '../../core/wallFaces'
import { floorOutline } from '../floors/floorOutline'
import { SLAB_PROUD, slabTest, stairHoles } from '../floors/slab'
import { reachesAbove } from '../stairs/landing'

export const POST_SIZE = 0.04
export const POST_GAP_MAX = 1.2
export const RAIL_WIDTH = 0.05
export const RAIL_HEIGHT = 0.04
export const GLASS_THICKNESS = 0.012
export const GLASS_BOTTOM = 0.1
export const GLASS_TOP = 0.95

/** a wall this close to an edge's line, and parallel to it, stands where the railing would */
const WALL_REACH = 0.1
/** the sine of the largest angle still taken as parallel */
const PARALLEL = 0.01
const SLACK = 1e-9

export type Run = [Vec2, Vec2]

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

/** Every part of the void's edges that no wall runs along, each in its edge's direction. */
export function railingRuns(nodes: readonly Vec2[], walls: readonly Wall[]): Run[] {
  return nodes.flatMap((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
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
  })
}

/** how far past the edge the floor is looked for: past a wall the void runs along (slabHoles), and a little more */
const beyondWalls = (walls: readonly Wall[]) => Math.max(WALL_THICKNESS / 2, ...walls.map(wallReach)) + SLAB_PROUD + 0.03
/** just past the edge, where another hole would already have begun */
const NEAR = 0.005
/** the step a run is walked in to find where floor starts and stops; each change is then halved down to SLACK */
const WALK = 0.05

/**
 * The parts of a run with floor on its far side: a railing guards a drop, so none stands where the
 * edge meets another void, a stair hole, or the open air past the rooms.
 */
export function guarded(
  run: Run,
  inside: readonly Vec2[],
  floor: (p: Vec2) => boolean,
  open: (p: Vec2) => boolean = () => false,
  beyond = beyondWalls([]),
): Run[] {
  const [a, b] = run
  const length = distance(a, b)
  const n = { x: -(b.z - a.z) / length, z: (b.x - a.x) / length }
  // Away from the void, by its winding: with positive signedArea the inside lies along n.
  const way = -Math.sign(signedArea(inside))
  const floored = (t: number) => {
    const p = pointAlong(a, b, t)
    const at = (d: number) => ({ x: p.x + way * n.x * d, z: p.z + way * n.z * d })
    // Right past the edge no other hole may start (a void however thin, a stair hole), and
    // further out, past any wall the void runs along, there must be floor.
    return !open(at(NEAR)) && floor(at(beyond))
  }
  const steps = Math.max(1, Math.ceil(length / WALK))
  const parts: [number, number][] = []
  let from: number | null = floored(0) ? 0 : null
  for (let i = 1; i <= steps; i++) {
    const t = (length * i) / steps
    const on = floored(t)
    if (on === (from !== null)) continue
    // Halve the step down to where it changes.
    let [low, high] = [(length * (i - 1)) / steps, t]
    while (high - low > 1e-4) {
      const half = (low + high) / 2
      if (floored(half) === on) high = half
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
    .filter(([s, t]) => t - s > POST_SIZE)
    .map(([s, t]): Run => [s === 0 ? a : pointAlong(a, b, s), t === length ? b : pointAlong(a, b, t)])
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
  return railingRuns(shape.nodes, walls).flatMap((run) => guarded(run, shape.nodes, floor, open, beyond))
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
export function stairRuns(doc: HouseDoc, stair: Stair): Run[] {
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
  return railingRuns(nodes, walls)
    .filter((run) => !onEdges(run, arrival))
    .flatMap((run) => guarded(run, nodes, floor, open, beyond))
    .flatMap((run) => offFeet(run, feet))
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

/** The parts of a run left once every foot edge lying along it is taken out; parts shorter than a post are dropped. */
export function offFeet(run: Run, feet: readonly [Vec2, Vec2][]): Run[] {
  const [a, b] = run
  const length = distance(a, b)
  if (length === 0 || feet.length === 0) return [run]
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const along = (p: Vec2) => (p.x - a.x) * u.x + (p.z - a.z) * u.z
  const off = (p: Vec2) => Math.abs((p.x - a.x) * u.z - (p.z - a.z) * u.x)
  // The stretches of the run each foot covers, as [from, to] along it.
  const taken = feet
    .filter(([p, q]) => off(p) <= ON_LINE && off(q) <= ON_LINE)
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

export function railingParts(runs: readonly Run[]): RailingParts {
  const posts = new Map<string, Omit<Bar, 'length'>>()
  const rails: Bar[] = []
  const panels: Bar[] = []
  for (const [a, b] of runs) {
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
