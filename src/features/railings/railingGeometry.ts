// v15 track R: a railing as plain boxes on its level (SPEC v15 rules 7 and 11). The meshes draw these boxes and the
// walker stops at the same segments, so the two always agree. Heights are metres above the railing's base.
import { GLASS_RAIL_THICKNESS, PARAPET_THICKNESS, RAILING_POST_GAP } from '../../core/constants'
import type { Railing, Vec2 } from '../../core/types'
import { builtKind } from './railingKinds'

/** A post is at each node and at least every this many metres between (a bays limit). */
export const POST_MAX_GAP = 1.0
/** a post's side (square), and a bar's width */
export const POST_SIZE = 0.05
export const BAR_SIZE = 0.012
/** the top rail's height and its depth across the line */
export const TOP_RAIL_SIZE = 0.04
/** the glass panel's foot, above the level's floor */
export const GLASS_FOOT = 0.05
/** no railing or handrail blocks the walker thinner than this, metres */
export const MIN_BLOCKER_THICKNESS = 0.05

/** One part of a railing: a box centred at (x, y, z) with its length along the run, turned by yaw about y. */
export interface RailingBox {
  part: 'steel' | 'glass' | 'body'
  x: number
  /** metres above the railing's base */
  y: number
  z: number
  length: number
  height: number
  thickness: number
  yaw: number
}

/** The run's direction and length; yaw turns local +x onto it (a rotation about y, as three.js reads it). */
export function runOf(a: Vec2, b: Vec2): { length: number; yaw: number; ux: number; uz: number } {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  return { length, yaw: Math.atan2(-dz, dx), ux: length ? dx / length : 1, uz: length ? dz / length : 0 }
}

/** The open polyline's segments, in order. */
export function railingSegments(nodes: readonly Vec2[]): [Vec2, Vec2][] {
  return nodes.slice(1).map((b, i) => [nodes[i], b])
}

/** How thick a railing's kind is, never under MIN_BLOCKER_THICKNESS. */
export function railingThickness(kind: Railing['kind']): number {
  const own = builtKind(kind) === 'solid' ? PARAPET_THICKNESS : kind === 'glass' ? GLASS_RAIL_THICKNESS : POST_SIZE
  return Math.max(own, MIN_BLOCKER_THICKNESS)
}

/** The posts' distances along a run of this length: at both ends and at most POST_MAX_GAP apart. */
export function postStations(length: number): number[] {
  const bays = Math.max(1, Math.ceil(length / POST_MAX_GAP - 1e-9))
  return Array.from({ length: bays + 1 }, (_, i) => (length * i) / bays)
}

/** How many vertical bars a bay of this clear width takes, so that bars stand at least RAILING_POST_GAP apart. */
export function barCount(bay: number): number {
  const inner = bay - POST_SIZE
  if (inner <= 0) return 0
  // k bars cut the inner width into k + 1 spaces: each bar and its space takes at least bar + gap.
  return Math.max(0, Math.floor(inner / (BAR_SIZE + RAILING_POST_GAP)) - 1)
}

/**
 * The boxes of a railing, one segment at a time. Bars: posts, vertical bars and a top rail. Glass: posts, a clear panel
 * and a top rail. Solid: one body, centred on the line, with no posts.
 */
export function railingBoxes(railing: Pick<Railing, 'nodes' | 'kind' | 'height'>): RailingBox[] {
  const out: RailingBox[] = []
  const top = railing.height
  for (const [a, b] of railingSegments(railing.nodes)) {
    const run = runOf(a, b)
    if (run.length < 1e-9) continue
    const at = (along: number, side = 0): { x: number; z: number } => ({
      x: a.x + run.ux * along - run.uz * side,
      z: a.z + run.uz * along + run.ux * side,
    })
    const box = (part: RailingBox['part'], from: number, to: number, y0: number, y1: number, thickness: number, side = 0): RailingBox => {
      const mid = at((from + to) / 2, side)
      return { part, x: mid.x, y: (y0 + y1) / 2, z: mid.z, length: to - from, height: y1 - y0, thickness, yaw: run.yaw }
    }
    if (builtKind(railing.kind) === 'solid') {
      out.push(box('body', 0, run.length, 0, top, PARAPET_THICKNESS))
      continue
    }
    const stations = postStations(run.length)
    // The top rail runs the whole run, over the posts.
    out.push(box('steel', 0, run.length, top - TOP_RAIL_SIZE, top, TOP_RAIL_SIZE))
    stations.forEach((s) => {
      const from = Math.max(0, s - POST_SIZE / 2)
      const to = Math.min(run.length, s + POST_SIZE / 2)
      out.push(box('steel', from, to, 0, top, POST_SIZE))
    })
    stations.slice(0, -1).forEach((s, i) => {
      const from = s + POST_SIZE / 2
      const to = stations[i + 1] - POST_SIZE / 2
      if (railing.kind === 'glass') {
        out.push(box('glass', from, to, GLASS_FOOT, top - TOP_RAIL_SIZE, GLASS_RAIL_THICKNESS))
        return
      }
      const bars = barCount(stations[i + 1] - s)
      for (let j = 1; j <= bars; j++) {
        const centre = from + ((to - from) * j) / (bars + 1)
        out.push(box('steel', centre - BAR_SIZE / 2, centre + BAR_SIZE / 2, 0, top - TOP_RAIL_SIZE, BAR_SIZE))
      }
    })
  }
  return out
}

/**
 * What stops the walker: one thin rectangle per segment, on the plan, from the railing's foot to its top (the Solid
 * shape of core/plan: its corners on the plan).
 */
export function railingWalls(nodes: readonly Vec2[], kind: Railing['kind']): Vec2[][] {
  const half = railingThickness(kind) / 2
  return railingSegments(nodes).flatMap(([a, b]) => {
    const run = runOf(a, b)
    if (run.length < 1e-9) return []
    // The normal to the run, on the plan: (-uz, ux).
    const nx = -run.uz * half
    const nz = run.ux * half
    return [[
      { x: a.x + nx, z: a.z + nz },
      { x: b.x + nx, z: b.z + nz },
      { x: b.x - nx, z: b.z - nz },
      { x: a.x - nx, z: a.z - nz },
    ]]
  })
}
