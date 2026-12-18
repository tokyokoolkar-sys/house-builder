// Object snapping (SPEC v11): what a pointer can catch on the house, and which catch wins. Pure.
// Tools ask `pickSnap` first and fall back to their grid when it returns null.
import { wallsOnLevel } from '../../core/levels'
import { straightFaces } from '../../core/wallFaces'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { wallMidpoint } from '../walls'
import { arcLength, pointAt } from '../walls/arc'
import { floorBulges } from '../floors/floorOutline'
import { edgeOf } from '../roofs/outline'

/** Snapping reaches this far on screen, in CSS pixels (SPEC v11 Q4). */
export const SNAP_PIXELS = 12

/** What caught, and so which marker shows: a dot, a triangle, a short line along the face, a dashed guide. */
export type SnapMark = 'end' | 'mid' | 'corner' | 'face' | 'guide'

export type SnapTarget =
  | { kind: 'point'; at: Vec2; mark: 'end' | 'mid' | 'corner'; owner: Id }
  /**
   * A face is the segment a–b. A guide is the line through a and b: all of it, or with `beyond` only past
   * its ends (where it is the wall's line carried on, outside the wall).
   */
  | { kind: 'line'; a: Vec2; b: Vec2; mark: 'face' | 'guide'; owner: Id; beyond?: boolean }

export interface SnapHit {
  at: Vec2
  mark: SnapMark
  /** for a face or guide: the line, so the marker can draw along it */
  line?: [Vec2, Vec2]
  /** a catch on a line (not where two cross): the point may still slide along it, to the grid */
  free?: boolean
}

/**
 * Which catches a tool gets (SPEC v11 rule 1). A face lies 7.5 cm from its wall's line, under 2 px at the
 * usual zoom, so a tool gets one or the other along a wall, never both:
 * - 'walls' (wall and room drawing, junction drags): ends, midpoints and the wall lines themselves (guides,
 *   whole), because walls join on their lines; no faces, no shape corners.
 * - 'shapes' (floors, voids, roofs, free shapes): ends, midpoints, corners, faces, and guides only past the
 *   wall's ends.
 */
export type SnapProfile = 'walls' | 'shapes'

export interface TargetOptions {
  /** objects being drawn or dragged never snap to themselves */
  exclude?: ReadonlySet<Id>
  /** default 'shapes' */
  profile?: SnapProfile
}

/**
 * Everything on a level a point can catch: wall ends and midpoints, both faces of every straight wall,
 * the line each straight wall lies on (a guide), and the corners of its floors, roofs and voids.
 * Walls that rise into the level from below count, as they do for rooms.
 */
export function snapTargets(doc: HouseDoc, levelId: Id, options: TargetOptions = {}): SnapTarget[] {
  const skip = options.exclude ?? new Set<Id>()
  const walls = options.profile === 'walls'
  const targets: SnapTarget[] = []
  for (const wall of wallsOnLevel(doc, levelId)) {
    if (skip.has(wall.id)) continue
    targets.push({ kind: 'point', at: wall.a, mark: 'end', owner: wall.id })
    targets.push({ kind: 'point', at: wall.b, mark: 'end', owner: wall.id })
    targets.push({ kind: 'point', at: wallMidpoint(wall), mark: 'mid', owner: wall.id })
    const faces = straightFaces(wall)
    if (!faces) continue
    if (!walls) for (const [a, b] of faces) targets.push({ kind: 'line', a, b, mark: 'face', owner: wall.id })
    targets.push({ kind: 'line', a: wall.a, b: wall.b, mark: 'guide', owner: wall.id, beyond: !walls })
  }
  if (walls) return targets
  const shapes = [...Object.values(doc.floors), ...Object.values(doc.roofs), ...Object.values(doc.voids)]
  for (const shape of shapes) {
    if (shape.levelId !== levelId || skip.has(shape.id)) continue
    for (const at of shape.nodes) targets.push({ kind: 'point', at, mark: 'corner', owner: shape.id })
  }
  // v19: a floor's curved edge offers its middle, as a curved wall does (its corners are its nodes still); v39 a void's.
  for (const floor of [...Object.values(doc.floors), ...Object.values(doc.voids)]) {
    if (floor.levelId !== levelId || skip.has(floor.id) || !floor.bulges) continue
    floor.nodes.forEach((_, i) => {
      const edge = edgeOf(floor.nodes, floorBulges(floor), i)
      if (edge.bulge !== 0) targets.push({ kind: 'point', at: pointAt(edge, arcLength(edge) / 2), mark: 'mid', owner: floor.id })
    })
  }
  return targets
}

const POINT_RANK: Record<'end' | 'corner' | 'mid', number> = { end: 0, corner: 1, mid: 2 }

const dist = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z)

/** The point of line a–b nearest p: on the segment only ('on'), past its ends only ('beyond'), or anywhere. */
function nearestOn(p: Vec2, a: Vec2, b: Vec2, where: 'on' | 'beyond' | 'any'): Vec2 | null {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  if (length2 === 0) return null
  const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2
  // Past a face's ends there is no face to sit on; a wall end or corner takes over there.
  if (where === 'on' && (t < 0 || t > 1)) return null
  if (where === 'beyond' && t >= 0 && t <= 1) return null
  return { x: a.x + dx * t, z: a.z + dz * t }
}

/** Where the lines through a–b and c–d cross; null when parallel. */
function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const denominator = r.x * s.z - r.z * s.x
  if (Math.abs(denominator) < 1e-9) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / denominator
  return { x: a.x + r.x * t, z: a.z + r.z * t }
}

/** Removes float noise so a snapped point compares and saves cleanly. */
const tidy = (p: Vec2): Vec2 => ({ x: Math.round(p.x * 1e9) / 1e9 + 0, z: Math.round(p.z * 1e9) / 1e9 + 0 })

/**
 * The catch for a pointer at p, within `radius` metres, or null (the tool then uses its grid).
 * 1. Points win over lines: the nearest point in reach, ties going to end, then corner, then midpoint.
 * 2. Else, where two lines in reach cross (a face meeting a guide, say), when that crossing is in reach too.
 * 3. Else the nearest line in reach; a face beats a guide at the same distance.
 */
export function pickSnap(p: Vec2, targets: readonly SnapTarget[], radius: number): SnapHit | null {
  let point: { hit: SnapHit; d: number; rank: number } | null = null
  const lines: { target: Extract<SnapTarget, { kind: 'line' }>; at: Vec2; d: number }[] = []
  for (const target of targets) {
    if (target.kind === 'point') {
      const d = dist(p, target.at)
      if (d > radius) continue
      const rank = POINT_RANK[target.mark]
      if (!point || d < point.d - 1e-9 || (Math.abs(d - point.d) <= 1e-9 && rank < point.rank)) {
        point = { hit: { at: tidy(target.at), mark: target.mark }, d, rank }
      }
      continue
    }
    const at = nearestOn(p, target.a, target.b, target.mark === 'face' ? 'on' : target.beyond ? 'beyond' : 'any')
    if (!at) continue
    const d = dist(p, at)
    if (d <= radius) lines.push({ target, at, d })
  }
  if (point) return point.hit
  if (lines.length === 0) return null
  lines.sort((m, n) => m.d - n.d || (m.target.mark === 'face' ? -1 : 1) - (n.target.mark === 'face' ? -1 : 1))
  let best: { at: Vec2; d: number; mark: SnapMark; line: [Vec2, Vec2] } | null = null
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const m = lines[i].target
      const n = lines[j].target
      const at = crossing(m.a, m.b, n.a, n.b)
      if (!at) continue
      const d = dist(p, at)
      if (d <= radius && (!best || d < best.d)) best = { at, d, mark: m.mark, line: [m.a, m.b] }
    }
  }
  if (best) return { at: tidy(best.at), mark: best.mark, line: best.line }
  const first = lines[0]
  return { at: tidy(first.at), mark: first.target.mark, line: [first.target.a, first.target.b], free: true }
}

/** How many metres one CSS pixel spans at `distance` metres from a perspective camera. */
export function metresPerPixel(distance: number, fovDegrees: number, viewportHeightPx: number): number {
  if (viewportHeightPx <= 0) return 0
  return (2 * distance * Math.tan((fovDegrees * Math.PI) / 360)) / viewportHeightPx
}

/**
 * Where a pointer at p lands (SPEC v11 rule 1), given the snap catch rules:
 * a catch on a point or a crossing is exact; a catch on a single line keeps the line and takes the grid along
 * it (the grid point's projection onto the line, inside a face's ends); no catch is the grid.
 * `allowed` false (Ctrl held, switch off) skips the catch. The lot clamp is the caller's, as before v11.
 */
export function resolveSnap(
  p: Vec2,
  targets: readonly SnapTarget[],
  radius: number,
  grid: (p: Vec2) => Vec2,
  allowed: boolean,
): { at: Vec2; hit: SnapHit | null } {
  const hit = allowed ? pickSnap(p, targets, radius) : null
  if (!hit) return { at: grid(p), hit: null }
  if (!hit.free || !hit.line) return { at: hit.at, hit }
  const [a, b] = hit.line
  const g = grid(p)
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  let t = ((g.x - a.x) * dx + (g.z - a.z) * dz) / length2
  if (hit.mark === 'face') t = Math.min(1, Math.max(0, t))
  const at = tidy({ x: a.x + dx * t, z: a.z + dz * t })
  return { at, hit: { ...hit, at } }
}
