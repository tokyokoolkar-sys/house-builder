// A void's railing, and v12 a stair hole's, as plain numbers: which stretches of its edges are open, and the posts, rail
// and glass along them. Pure, tested.
import { WALL_THICKNESS } from '../../core/constants'
import { distance, pointAlong, pointInPolygon, signedArea } from '../../core/geometry'
import { levelIndex, stairRise, wallsOnLevel } from '../../core/levels'
import { stairArrival, stairFootprint } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2, Void, Wall } from '../../core/types'
import { isHidden } from '../../core/lockFlags'
import { wallReach } from '../../core/wallFaces'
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
  const others = [...stairHoles(doc, shape.levelId), ...Object.values(doc.voids).filter((v) => v.levelId === shape.levelId && v.id !== shape.id).map((v) => v.nodes)]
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
      .map((v) => v.nodes),
  ]
  const open = (p: Vec2) => others.some((hole) => pointInPolygon(p, hole))
  const walls = wallsOnLevel(doc, above.id)
  const beyond = beyondWalls([...walls, ...wallsOnLevel(doc, stair.levelId)])
  // v25 (V25): a stair standing on the level above takes the hole's edge it stands on, so no railing crosses its foot.
  const upstairs = Object.values(doc.stairs)
    .filter((other) => other.levelId === above.id && !isHidden(doc, 'stair', other))
    .map((other) => stairFootprint(other, stairRise(doc, other)))
  return railingRuns(nodes, walls)
    .filter((run) => !onEdges(run, arrival))
    .flatMap((run) => guarded(run, nodes, floor, open, beyond))
    .flatMap((run) => outside(run, upstairs))
}

/** Within this of a footprint's edge, a point of a run is under that footprint. */
const UNDER = 1e-6

/** The parts of a run that lie outside every footprint (one standing on its edge counts as over it). */
export function outside(run: Run, footprints: readonly (readonly Vec2[])[]): Run[] {
  if (footprints.length === 0) return [run]
  const [a, b] = run
  const length = distance(a, b)
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const along = (p: Vec2) => (p.x - a.x) * u.x + (p.z - a.z) * u.z
  // Where the run may go in or out: where it meets a footprint's edge, or passes one of its corners.
  const cuts = new Set<number>([0, length])
  for (const ring of footprints) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      for (const corner of [p, q]) if (distanceToSegment(corner, a, b) < UNDER) cuts.add(Math.min(length, Math.max(0, along(corner))))
      const t = crossing(a, b, p, q)
      if (t !== null) cuts.add(t * length)
    })
  }
  const covered = (p: Vec2) =>
    footprints.some((ring) => pointInPolygon(p, ring) || ring.some((q, i) => distanceToSegment(p, q, ring[(i + 1) % ring.length]) < UNDER))
  const sorted = [...cuts].sort((p, q) => p - q)
  const parts: [number, number][] = []
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [s, t] = [sorted[i], sorted[i + 1]]
    if (t - s < SLACK || covered(pointAlong(a, b, (s + t) / 2))) continue
    const last = parts.at(-1)
    if (last && Math.abs(last[1] - s) < SLACK) last[1] = t
    else parts.push([s, t])
  }
  return parts
    .filter(([s, t]) => t - s > POST_SIZE)
    .map(([s, t]): Run => [s === 0 ? a : pointAlong(a, b, s), t === length ? b : pointAlong(a, b, t)])
}

/** Where along a → b (0..1) it crosses p → q, or null when they do not cross at a single point. */
function crossing(a: Vec2, b: Vec2, p: Vec2, q: Vec2): number | null {
  const [rx, rz, sx, sz] = [b.x - a.x, b.z - a.z, q.x - p.x, q.z - p.z]
  const denominator = rx * sz - rz * sx
  if (Math.abs(denominator) < 1e-12) return null
  const t = ((p.x - a.x) * sz - (p.z - a.z) * sx) / denominator
  const v = ((p.x - a.x) * rz - (p.z - a.z) * rx) / denominator
  return t > 0 && t < 1 && v >= 0 && v <= 1 ? t : null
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
