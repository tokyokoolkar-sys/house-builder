// Object snapping (SPEC v11, v42 S1-S6): what a pointer can catch on the house, and which catch wins. Pure.
// Tools ask `pickSnap` first and fall back to their grid when it returns null.
import { levelBelow, wallsOnLevel } from '../../core/levels'
import type { FloorShape, HouseDoc, Id, RoofShape, Vec2, Void, Wall } from '../../core/types'
import { wallMidpoint } from '../walls'
import { arcLength, arcOf, circleCircle, closestAlong, lineCircle, pointAt, type Curve } from '../walls/arc'
import { floorBulges } from '../floors/floorOutline'
import { edgeOf, sampleOutline } from '../roofs/outline'
import { drawnRoof, resolveSmooth } from '../roofs/smoothPoints'
import { drawnOutline } from '../floors/flush'
import { roundAlongside, roundnessOf, roundsSlab } from '../floors/roundness'
import { slabArcs } from '../roofs/surface'
import { wallCorners, type FaceCorner, type WallCorners } from './wallCorners'

/** Snapping reaches this far on screen, in CSS pixels (SPEC v11 Q4). */
export const SNAP_PIXELS = 12

/**
 * What caught, and so which marker shows (v42 S5): a dot on a wall end, a ring on a corner, a triangle on a midpoint,
 * the wall's whole line (a point on the wall's line), a short bar along a face, a short dashed bar along a part's
 * edge, a dashed guide past a wall's end.
 */
export type SnapMark = 'end' | 'mid' | 'corner' | 'line' | 'face' | 'edge' | 'guide'

type LineMark = 'line' | 'face' | 'edge' | 'guide'

export type SnapTarget =
  | {
      kind: 'point'
      at: Vec2
      mark: 'end' | 'mid' | 'corner'
      owner: Id
      /** v56 (SPEC v56 rule 7): the walls' faces that make this corner; absent for a part's own corner */
      faces?: FaceCorner['faces']
      /** v56: a wall end others join: this far round it, walls' lines make no crossing to catch, only their corner */
      clear?: number
    }
  /**
   * A wall's line, a face or a part's edge is the segment a–b. A guide is the line through a and b: all of it, or
   * with `beyond` only past its ends (where it is the wall's line carried on, outside the wall).
   */
  | {
      kind: 'line'
      a: Vec2
      b: Vec2
      mark: LineMark
      owner: Id
      beyond?: boolean
      /** v56 (SPEC v56 rule 7): a wall's line, face or guide: its ends where other walls join it */
      joined?: readonly Vec2[]
      /** v46: a piece of a part's rounded outline: two pieces of one outline never make a crossing to catch */
      chain?: true
    }
  /** v42 S1, S4: a curved wall's line or a part's curved edge, along its arc */
  | { kind: 'arc'; curve: Curve; mark: 'line' | 'edge'; owner: Id }

export interface SnapHit {
  at: Vec2
  mark: SnapMark
  /** for a catch on a straight line: the line, so the marker can draw along it */
  line?: [Vec2, Vec2]
  /** for a catch on an arc: the curve */
  curve?: Curve
  /** where two lines cross: the other line (or curve) and what it is, so the marker shows both (v42 S5) */
  cross?: [Vec2, Vec2]
  crossCurve?: Curve
  crossMark?: SnapMark
  /** a catch on a line (not where two cross): the point may still slide along it, to the grid */
  free?: boolean
}

/**
 * Which catches a tool gets (SPEC v11 rule 1, v42 S1-S4):
 * - 'walls' (wall and room drawing, junction drags): ends, midpoints, the walls' lines and their guides past their
 *   ends, because walls join on their lines; no faces, no parts.
 * - 'shapes' (floors, voids, roofs, free shapes): those, the walls' faces, and the corners and edges of the level's
 *   floors, roofs, voids and railings.
 * Both take the walls of the level below as well as the level's own (S3).
 */
export type SnapProfile = 'walls' | 'shapes'

export interface TargetOptions {
  /** objects being drawn or dragged never snap to themselves */
  exclude?: ReadonlySet<Id>
  /** default 'shapes' */
  profile?: SnapProfile
}

const curveOf = ({ a, b, bulge }: Pick<Wall, 'a' | 'b' | 'bulge'>): Curve => ({ a, b, bulge })

/**
 * v46 (SPEC v46 rules 6, 7): a floor's, roof's or void's edges as drawn: a floor's and a flat roof's curves through
 * Smooth points worked out (a pitched roof and a void draw theirs Sharp).
 */
function drawnEdges(shape: FloorShape | RoofShape | Void): { nodes: Vec2[]; bulges: number[] } {
  const smooth = 'style' in shape ? (shape.style === 'flat' ? shape.smooth : undefined) : 'smooth' in shape ? shape.smooth : undefined
  return resolveSmooth(shape.nodes, floorBulges(shape), smooth)
}

/**
 * Everything on a level a point can catch: the ends, midpoints and lines of its walls (and of the walls of the level
 * below, v42 S3; walls rising into the level count, as they do for rooms), the faces of every straight one, a guide
 * past each straight one's ends, v56 the corners the faces make, and the corners and edges of its floors, roofs, voids and railings.
 */
/** per house: each rounding part's rounded outline (roundedEdges), asked on every pointer move; a stored house never changes */
const roundedMemo = new WeakMap<HouseDoc, Map<Id, Vec2[] | null>>()

/**
 * v46 (SPEC v46 rule 25): a part's edges as drawn when it rounds: a floor's drawn outline (its share of a fused group);
 * a flat roof's outline rounded alongside its slab's rim (roundAlongside). Null for a part that does not round.
 */
function roundedEdges(doc: HouseDoc, shape: FloorShape | RoofShape | Void): Vec2[] | null {
  let known = roundedMemo.get(doc)
  if (!known) roundedMemo.set(doc, (known = new Map()))
  if (known.has(shape.id)) return known.get(shape.id) ?? null
  let out: Vec2[] | null = null
  if (doc.floors[shape.id] === shape && roundnessOf(shape as FloorShape) > 0) out = drawnOutline(doc, shape as FloorShape)
  else if (doc.roofs[shape.id] === shape && roundsSlab(shape as RoofShape)) {
    const drawn = drawnRoof(shape as RoofShape)
    out = [...roundAlongside(sampleOutline(drawn.nodes, drawn.bulges), slabArcs(doc, shape as RoofShape))]
  }
  known.set(shape.id, out)
  return out
}

export function snapTargets(doc: HouseDoc, levelId: Id, options: TargetOptions = {}): SnapTarget[] {
  const skip = options.exclude ?? new Set<Id>()
  const walls = options.profile === 'walls'
  const targets: SnapTarget[] = []
  const own = wallsOnLevel(doc, levelId)
  const under = levelBelow(doc, levelId)
  const below = under ? wallsOnLevel(doc, under.id).filter((wall) => !own.includes(wall)) : []
  // v56 (SPEC v56 rule 7): the corners as drawn, for what catches the walls' faces.
  const made = walls ? null : wallCorners(doc, levelId)
  const madeBelow = !walls && under && below.length ? wallCorners(doc, under.id) : null
  const cornersOf = (all: WallCorners | null) => {
    for (const { at, faces } of all?.corners ?? []) {
      const owners = faces.map(({ wall }) => wall)
      if (!owners.some((id) => skip.has(id))) targets.push({ kind: 'point', at, mark: 'corner', owner: owners[0], faces })
    }
  }
  cornersOf(made)
  cornersOf(madeBelow)
  for (const wall of [...own, ...below]) {
    if (skip.has(wall.id)) continue
    const corners = own.includes(wall) ? made : madeBelow
    const clear = corners?.joints.get(wall.id) ?? [null, null]
    const joined = [wall.a, wall.b].filter((_, end) => clear[end] !== null)
    ;[wall.a, wall.b].forEach((at, end) => targets.push({ kind: 'point', at, mark: 'end', owner: wall.id, ...(clear[end] === null ? {} : { clear: clear[end] }) }))
    targets.push({ kind: 'point', at: wallMidpoint(wall), mark: 'mid', owner: wall.id })
    // A bulge too small to bend the wall (arcOf null) leaves it straight: its line and guide (faces only if it has them).
    if (arcOf(curveOf(wall))) {
      targets.push({ kind: 'arc', curve: curveOf(wall), mark: 'line', owner: wall.id })
      continue
    }
    const joins = joined.length ? { joined } : {}
    for (const [a, b] of corners?.faces.get(wall.id) ?? []) targets.push({ kind: 'line', a, b, mark: 'face', owner: wall.id, ...joins })
    targets.push({ kind: 'line', a: wall.a, b: wall.b, mark: 'line', owner: wall.id, ...joins })
    targets.push({ kind: 'line', a: wall.a, b: wall.b, mark: 'guide', owner: wall.id, beyond: true, ...joins })
  }
  if (walls) return targets
  const shapes = [...Object.values(doc.floors), ...Object.values(doc.roofs), ...Object.values(doc.voids)]
  for (const shape of shapes) {
    if (shape.levelId !== levelId || skip.has(shape.id)) continue
    for (const at of shape.nodes) targets.push({ kind: 'point', at, mark: 'corner', owner: shape.id })
    // v46 (SPEC v46 rule 25): a part that rounds offers its rounded outline's edges, as one chain.
    const rounded = roundedEdges(doc, shape)
    if (rounded) {
      rounded.forEach((a, i) => targets.push({ kind: 'line', a, b: rounded[(i + 1) % rounded.length], mark: 'edge', owner: shape.id, chain: true }))
      continue
    }
    // v42 S4: its edges, straight or curved; v46 (SPEC v46 rule 25), as drawn, curves through Smooth points worked out.
    const drawn = drawnEdges(shape)
    drawn.nodes.forEach((_, i) => {
      const edge = edgeOf(drawn.nodes, drawn.bulges, i)
      if (edge.bulge === 0) targets.push({ kind: 'line', a: edge.a, b: edge.b, mark: 'edge', owner: shape.id })
      else targets.push({ kind: 'arc', curve: curveOf(edge), mark: 'edge', owner: shape.id })
    })
  }
  // v19: a floor's curved edge offers its middle, as a curved wall does (its corners are its nodes still); v39 a void's.
  for (const floor of [...Object.values(doc.floors), ...Object.values(doc.voids)]) {
    if (floor.levelId !== levelId || skip.has(floor.id)) continue
    const drawn = drawnEdges(floor)
    drawn.nodes.forEach((_, i) => {
      const edge = edgeOf(drawn.nodes, drawn.bulges, i)
      if (edge.bulge !== 0) targets.push({ kind: 'point', at: pointAt(edge, arcLength(edge) / 2), mark: 'mid', owner: floor.id })
    })
  }
  // v42 S4: a railing's points and the runs between them (an open line).
  for (const railing of Object.values(doc.railings)) {
    if (railing.levelId !== levelId || skip.has(railing.id)) continue
    railing.nodes.forEach((at, i) => {
      targets.push({ kind: 'point', at, mark: 'corner', owner: railing.id })
      const next = railing.nodes[i + 1]
      if (next) targets.push({ kind: 'line', a: at, b: next, mark: 'edge', owner: railing.id })
    })
  }
  return targets
}

const POINT_RANK: Record<'end' | 'corner' | 'mid', number> = { end: 0, corner: 1, mid: 2 }

const dist = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z)

/** The point of line a–b nearest p: on the segment only ('on'), past its ends only ('beyond'), or anywhere. */
function nearestOn(p: Vec2, a: Vec2, b: Vec2, where: 'on' | 'beyond' | 'any' | 'clamp'): Vec2 | null {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  if (length2 === 0) return null
  const along = ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2
  // v46: a piece of a rounded outline holds the pointer at its ends too, so the outside of a bend has no gaps.
  const t = where === 'clamp' ? Math.max(0, Math.min(1, along)) : along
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

/** A coordinate within a trillionth of a clean value takes it; others stay as they are (a point on an arc stays on it). */
const clean = (v: number): number => {
  const round = Math.round(v * 1e9) / 1e9
  return Math.abs(round - v) < 1e-12 ? round + 0 : v
}
const tidyOnArc = (p: Vec2): Vec2 => ({ x: clean(p.x), z: clean(p.z) })

/** At one distance, a wall's line beats a face, a face a part's edge, an edge a guide (v42 S2, S4). */
const LINE_RANK: Record<LineMark, number> = { line: 0, face: 1, edge: 2, guide: 3 }

type Lined = Extract<SnapTarget, { kind: 'line' | 'arc' }>

/** The point of a line or arc target nearest p, or null where the target is not (past a face's ends, say). */
function nearestOnTarget(p: Vec2, target: Lined): Vec2 | null {
  if (target.kind === 'arc') return pointAt(target.curve, closestAlong(target.curve, p))
  return nearestOn(p, target.a, target.b, target.mark === 'guide' ? (target.beyond ? 'beyond' : 'any') : target.chain ? 'clamp' : 'on')
}

/** Where two targets' lines meet near p: straight lines as endless lines (v11), an arc only on its own sweep. */
function meeting(m: Lined, n: Lined, p: Vec2): Vec2 | null {
  if (m.kind === 'line' && n.kind === 'line') return crossing(m.a, m.b, n.a, n.b)
  const onCurve = (q: Vec2, curve: Curve) => dist(q, pointAt(curve, closestAlong(curve, q))) < 1e-6
  const nearest = (qs: Vec2[]) => qs.sort((q, r) => dist(p, q) - dist(p, r))[0] ?? null
  if (m.kind === 'arc' && n.kind === 'arc') {
    const [first, second] = [arcOf(m.curve), arcOf(n.curve)]
    if (!first || !second) return null
    return nearest(circleCircle(first, second).filter((q) => onCurve(q, m.curve) && onCurve(q, n.curve)))
  }
  const [arc, line] = (m.kind === 'arc' ? [m, n] : [n, m]) as [Extract<Lined, { kind: 'arc' }>, Extract<Lined, { kind: 'line' }>]
  const circle = arcOf(arc.curve)
  if (!circle) return null
  return nearest(lineCircle(line.a, line.b, circle).filter((q) => onCurve(q, arc.curve)))
}

/** v46: a piece of a rounded outline meets another line only on itself, never on the endless line it lies along. */
function onPiece(q: Vec2 | null, target: Lined): Vec2 | null {
  if (!q || target.kind !== 'line' || !target.chain) return q
  const near = nearestOn(q, target.a, target.b, 'clamp')
  return near && dist(near, q) < 1e-6 ? q : null
}

/** A target's line or curve, as a hit carries it. */
const shapeOf = (target: Lined): Pick<SnapHit, 'line' | 'curve'> => (target.kind === 'arc' ? { curve: target.curve } : { line: [target.a, target.b] })

/** v56 (SPEC v56 rule 7): the lines of two walls that share a corner: what they make there is the corner's own points. */
const shareCorner = (m: Lined, n: Lined): boolean =>
  m.kind === 'line' && n.kind === 'line' && !!m.joined && !!n.joined && m.joined.some((p) => n.joined!.some((q) => dist(p, q) < 1e-6))

/**
 * The catch for a pointer at p, within `radius` metres, or null (the tool then uses its grid).
 * 1. Points win over lines: the nearest point in reach, ties going to end, then corner, then midpoint.
 * 2. Along a wall, its line wins over a face whenever both are in reach (v42 S2): a face catches only zoomed in.
 * 3. Else, where two lines in reach cross (a wall's line meeting another's, say), when that crossing is in reach too;
 *    v56 (SPEC v56 rule 7), but for a wall's at a corner, where only the corner itself is one.
 * 4. Else the nearest line in reach; at one distance a wall's line, then a face, then a part's edge, then a guide.
 */
export function pickSnap(p: Vec2, targets: readonly SnapTarget[], radius: number): SnapHit | null {
  let point: { hit: SnapHit; d: number; rank: number } | null = null
  let lines: { target: Lined; at: Vec2; d: number }[] = []
  const clear: { at: Vec2; clear: number }[] = []
  for (const target of targets) {
    if (target.kind === 'point') {
      const d = dist(p, target.at)
      if (target.clear !== undefined && d <= radius + target.clear) clear.push({ at: target.at, clear: target.clear })
      if (d > radius) continue
      const rank = POINT_RANK[target.mark]
      if (!point || d < point.d - 1e-9 || (Math.abs(d - point.d) <= 1e-9 && rank < point.rank)) {
        point = { hit: { at: tidy(target.at), mark: target.mark }, d, rank }
      }
      continue
    }
    const at = nearestOnTarget(p, target)
    if (!at) continue
    const d = dist(p, at)
    if (d <= radius) lines.push({ target, at, d })
  }
  if (point) return point.hit
  if (lines.some(({ target }) => target.mark === 'line')) lines = lines.filter(({ target }) => target.mark !== 'face')
  if (lines.length === 0) return null
  lines.sort((m, n) => m.d - n.d || LINE_RANK[m.target.mark] - LINE_RANK[n.target.mark])
  let best: { at: Vec2; d: number; first: Lined; second: Lined } | null = null
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const [first, second] = [lines[i].target, lines[j].target]
      if (first.kind === 'line' && second.kind === 'line' && first.chain && second.chain && first.owner === second.owner) continue
      if (shareCorner(first, second)) continue
      const at = onPiece(onPiece(meeting(first, second, p), first), second)
      if (!at) continue
      const d = dist(p, at)
      if (d > radius || (best && d >= best.d)) continue
      if ((first.mark !== 'edge' || second.mark !== 'edge') && clear.some((corner) => dist(corner.at, at) <= corner.clear)) continue
      best = { at, d, first, second }
    }
  }
  if (best) {
    const other = shapeOf(best.second)
    const onArc = best.first.kind === 'arc' || best.second.kind === 'arc'
    return { at: onArc ? tidyOnArc(best.at) : tidy(best.at), mark: best.first.mark, ...shapeOf(best.first), ...(other.line ? { cross: other.line } : { crossCurve: other.curve }), crossMark: best.second.mark }
  }
  const first = lines[0]
  // A point on an arc is only cleaned of noise: rounding would take it off the curve.
  return { at: first.target.kind === 'arc' ? tidyOnArc(first.at) : tidy(first.at), mark: first.target.mark, ...shapeOf(first.target), free: true }
}

/** How many metres one CSS pixel spans at `distance` metres from a perspective camera. */
export function metresPerPixel(distance: number, fovDegrees: number, viewportHeightPx: number): number {
  if (viewportHeightPx <= 0) return 0
  return (2 * distance * Math.tan((fovDegrees * Math.PI) / 360)) / viewportHeightPx
}

/**
 * Where a pointer at p lands (SPEC v11 rule 1), given the snap catch rules:
 * a catch on a point or a crossing is exact; a catch on a single line keeps the line and takes the grid along
 * it (the grid point's projection onto the line, inside its ends unless it is a guide; onto an arc, on the arc); no
 * catch is the grid.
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
  if (!hit.free) return { at: hit.at, hit }
  if (hit.curve) {
    // v42 S1: along an arc, the grid point taken onto it (closestAlong keeps it on the arc).
    const at = tidyOnArc(pointAt(hit.curve, closestAlong(hit.curve, grid(p))))
    return { at, hit: { ...hit, at } }
  }
  if (!hit.line) return { at: hit.at, hit }
  const [a, b] = hit.line
  const g = grid(p)
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  let t = ((g.x - a.x) * dx + (g.z - a.z) * dz) / length2
  // Only a guide runs on past its wall: a wall's line, a face and an edge keep the point between their ends.
  if (hit.mark !== 'guide') t = Math.min(1, Math.max(0, t))
  const at = tidy({ x: a.x + dx * t, z: a.z + dz * t })
  return { at, hit: { ...hit, at } }
}
