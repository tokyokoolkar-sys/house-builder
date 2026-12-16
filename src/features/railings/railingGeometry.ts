// v15 track R: a railing as plain boxes on its level (SPEC v15 rules 7 and 11). The meshes draw these boxes and the
// walker stops at the same segments, so the two always agree. Heights are metres above the railing's base.
import { GLASS_RAIL_THICKNESS, PARAPET_THICKNESS, RAILING_POST_GAP } from '../../core/constants'
import type { Railing, Vec2 } from '../../core/types'
import { isFence } from './railingKinds'
import { screenDepth } from './screen/screenFace'

/** A post is at each node and at least every this many metres between (a bays limit). */
export const POST_MAX_GAP = 1.0
/** v19: a fence's posts stand at least every this many metres (SPEC v19 rule 7) */
export const FENCE_POST_GAP = 2.0
/** a fence post's side (square); a wire fence's posts are slimmer */
export const FENCE_POST_SIZE = 0.09
export const WIRE_POST_SIZE = 0.06
/** picket boards: their width, the gap between them, their thickness and the height of their pointed tops */
export const PICKET_WIDTH = 0.09
export const PICKET_GAP = 0.06
export const PICKET_THICKNESS = 0.02
export const PICKET_TIP = 0.08
/** the two rails behind the pickets: their height and depth, and their heights as shares of the fence's */
export const FENCE_RAIL_SIZE = 0.07
export const FENCE_RAIL_DEPTH = 0.03
const PICKET_RAILS = [0.2, 0.75]
/** slatted boards: horizontal, this high with this gap between, this thick */
export const SLAT_HEIGHT = 0.12
export const SLAT_GAP = 0.02
export const SLAT_THICKNESS = 0.02
/** a panel fence's solid boards */
export const PANEL_THICKNESS = 0.04
/** a wire fence: this many strands, each this thick */
export const WIRE_STRANDS = 5
export const WIRE_SIZE = 0.004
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
  /** v19: a picket's pointed top, a gable in the run's plane over this box; absent = a plain box */
  shape?: 'point'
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
  // A fence is as thick as its posts, its widest part.
  const own = kind === 'solid' ? PARAPET_THICKNESS : kind === 'glass' ? GLASS_RAIL_THICKNESS : isFence(kind) ? fencePostSize(kind) : POST_SIZE
  return Math.max(own, MIN_BLOCKER_THICKNESS)
}

/** A fence post's side for its kind. */
export const fencePostSize = (kind: Railing['kind']): number => (kind === 'wire' ? WIRE_POST_SIZE : FENCE_POST_SIZE)

/** The posts' distances along a run of this length: at both ends and at most `gap` (POST_MAX_GAP) apart. */
export function postStations(length: number, gap = POST_MAX_GAP): number[] {
  const bays = Math.max(1, Math.ceil(length / gap - 1e-9))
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
 * and a top rail. Solid: one body, centred on the line, with no posts. Screen: none.
 */
export function railingBoxes(railing: Pick<Railing, 'nodes' | 'kind' | 'height'>): RailingBox[] {
  const out: RailingBox[] = []
  // v36: a screen has no posts or rails; its pattern is drawn on its own (SPEC v36 rule 14, track E).
  if (railing.kind === 'screen') return out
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
    if (isFence(railing.kind)) {
      fenceBoxes(railing.kind, run.length, top, box, out)
      continue
    }
    if (railing.kind === 'solid') {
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

type BoxOf = (part: RailingBox['part'], from: number, to: number, y0: number, y1: number, thickness: number, side?: number) => RailingBox

/** How many boards of `width` with `gap` between fit across `span` (none when not one does). */
export function boardCount(span: number, width: number, gap: number): number {
  return span < width ? 0 : Math.floor((span + gap) / (width + gap) + 1e-9)
}

/**
 * v19: one run of a fence (SPEC v19 rule 7), all 'steel' (the trim finish): posts at most FENCE_POST_GAP apart, and
 * per bay its kind's infill. Picket: upright boards with pointed tops on two rails behind them. Slatted: horizontal
 * boards, stacked down from the top. Panel: one thin solid board. Wire: thin strands at even heights.
 */
function fenceBoxes(kind: Railing['kind'], length: number, top: number, box: BoxOf, out: RailingBox[]): void {
  const post = fencePostSize(kind)
  const stations = postStations(length, FENCE_POST_GAP)
  for (const s of stations) out.push(box('steel', Math.max(0, s - post / 2), Math.min(length, s + post / 2), 0, top, post))
  stations.slice(0, -1).forEach((s, i) => {
    const from = Math.min(length, s + post / 2)
    const to = Math.max(from, stations[i + 1] - post / 2)
    const span = to - from
    if (span < 1e-6) return
    if (kind === 'panel') {
      out.push(box('steel', from, to, 0, top, PANEL_THICKNESS))
      return
    }
    if (kind === 'wire') {
      for (let k = 1; k <= WIRE_STRANDS; k++) {
        const y = (top * k) / WIRE_STRANDS
        out.push(box('steel', from, to, y - WIRE_SIZE, y, WIRE_SIZE))
      }
      return
    }
    if (kind === 'slatted') {
      const slats = boardCount(top, SLAT_HEIGHT, SLAT_GAP)
      for (let k = 0; k < slats; k++) {
        const y1 = top - k * (SLAT_HEIGHT + SLAT_GAP)
        out.push(box('steel', from, to, y1 - SLAT_HEIGHT, y1, SLAT_THICKNESS))
      }
      return
    }
    // Picket: the rails sit behind the boards, the posts hold both.
    const behind = -(PICKET_THICKNESS + FENCE_RAIL_DEPTH) / 2
    for (const share of PICKET_RAILS) {
      const y = top * share
      out.push(box('steel', from, to, y - FENCE_RAIL_SIZE / 2, y + FENCE_RAIL_SIZE / 2, FENCE_RAIL_DEPTH, behind))
    }
    const boards = boardCount(span, PICKET_WIDTH, PICKET_GAP)
    if (boards === 0) return
    // Evenly spread: the boards keep their width, the gaps share what is left.
    const gap = boards > 1 ? (span - boards * PICKET_WIDTH) / (boards - 1) : 0
    const first = boards > 1 ? from : from + (span - PICKET_WIDTH) / 2
    const tip = Math.min(PICKET_TIP, top / 2)
    for (let k = 0; k < boards; k++) {
      const a = first + k * (PICKET_WIDTH + gap)
      out.push(box('steel', a, a + PICKET_WIDTH, 0, top - tip, PICKET_THICKNESS))
      out.push({ ...box('steel', a, a + PICKET_WIDTH, top - tip, top, PICKET_THICKNESS), shape: 'point' })
    }
  })
}

/**
 * What stops the walker: one thin rectangle per segment, on the plan, from the railing's foot to its top (the Solid
 * shape of core/plan: its corners on the plan). v36 (SPEC v36 rule 14): a screen's is as thick as its cells and their
 * largest push either way (it stands centred), from `facade` and the height its face is laid out over.
 */
export function railingWalls(nodes: readonly Vec2[], kind: Railing['kind'], screen?: Pick<Railing, 'facade' | 'height'>): Vec2[][] {
  const own = kind === 'screen' ? screenDepth({ kind, nodes: [...nodes], facade: screen?.facade, height: screen?.height ?? 0 }) : railingThickness(kind)
  const half = Math.max(own, MIN_BLOCKER_THICKNESS) / 2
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
