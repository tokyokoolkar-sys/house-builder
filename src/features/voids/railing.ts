// A void's railing as plain numbers: which stretches of its edges are open, and the posts, rail
// and glass along them. Pure, tested.
import { distance, pointAlong } from '../../core/geometry'
import { wallsOnLevel } from '../../core/levels'
import type { HouseDoc, Vec2, Void, Wall } from '../../core/types'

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

/** Where this void's railing runs: none while it is off. A tall wall rising into the level counts. */
export function voidRuns(doc: HouseDoc, shape: Void): Run[] {
  return shape.railing ? railingRuns(shape.nodes, wallsOnLevel(doc, shape.levelId)) : []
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
