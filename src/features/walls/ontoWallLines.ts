// v42 phase 5 (SPEC v42 O1): a house saved before v26 drew its floors, voids, roofs and railings to a wall's face, a
// little off its line. Each edge of one that runs along a wall, within reach of its line, moves onto that
// line whole (a corner where two such edges meet goes to where their lines cross), so the part meets the wall as the
// fit rule (F1) has it. Moving points one by one would tilt an edge whose other end is out of reach. Pure: save.ts
// runs it once, as one undo step, when such a house opens.
import { isSimplePolygon } from '../../core/geometry'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import { arcLength, arcOf, pointAt } from './arc'

/**
 * How far off its line an edge may lie and still move onto it: half the wall's thickness, but at least this (v42 round
 * 3, the user's call: older saves drew parts a little past a 15 cm wall's face, 10 cm off its line).
 */
export const ONTO_REACH_MIN = 0.1
/** The reach is inclusive, to a micrometre: in floats 1.1 − 1.0 is a hair over 0.1. */
const EDGE = 1e-6
/** Two lines cross where they are more than this far off parallel (a sine), as ALONG_TURN reads in floors/slab.ts. */
const CROSS_TURN = 0.05
/** A point this close to where it would go has not moved. */
const STILL = 1e-9
/** Two points of a part this close after the move would be one: the part keeps its points. */
const SAME = 1e-6

type Line =
  | { kind: 'straight'; a: Vec2; u: Vec2; length: number; reach: number }
  | { kind: 'circle'; center: Vec2; radius: number; start: number; sweep: number; reach: number }

function lineOf(wall: Wall): Line | null {
  const reach = Math.max(wallThickness(wall) / 2, ONTO_REACH_MIN)
  const arc = arcOf(wall)
  if (arc) return { kind: 'circle', center: arc.center, radius: arc.radius, start: arc.startAngle, sweep: arc.sweep, reach }
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  if (length <= SAME) return null
  return { kind: 'straight', a: wall.a, u: { x: (wall.b.x - wall.a.x) / length, z: (wall.b.z - wall.a.z) / length }, length, reach }
}

const sub = (p: Vec2, q: Vec2): Vec2 => ({ x: p.x - q.x, z: p.z - q.z })
const cross = (p: Vec2, q: Vec2): number => p.x * q.z - p.z * q.x
const dot = (p: Vec2, q: Vec2): number => p.x * q.x + p.z * q.z
const gap = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.z - q.z)

/** Metres from the line (the whole line or circle, not the wall alone). */
function off(line: Line, p: Vec2): number {
  if (line.kind === 'straight') return Math.abs(cross(line.u, sub(p, line.a)))
  return Math.abs(gap(p, line.center) - line.radius)
}

/** The foot of p on the line or circle. */
function foot(line: Line, p: Vec2): Vec2 {
  if (line.kind === 'straight') {
    const s = dot(sub(p, line.a), line.u)
    return { x: line.a.x + s * line.u.x, z: line.a.z + s * line.u.z }
  }
  const r = gap(p, line.center)
  // The centre itself is no nearer one point of the circle than another; it is never in reach of a wall's line.
  if (r <= SAME) return p
  return { x: line.center.x + (line.radius * (p.x - line.center.x)) / r, z: line.center.z + (line.radius * (p.z - line.center.z)) / r }
}

/** Whether a point's foot lies on the wall, or past one of its ends by no more than `room` (its reach). */
function within(line: Line, p: Vec2, room = line.reach + EDGE): boolean {
  if (line.kind === 'straight') {
    const s = dot(sub(p, line.a), line.u)
    return s >= -room && s <= line.length + room
  }
  // Radians from a, the way the arc runs, in [0, 2π): on the arc up to its sweep, else past b or (coming round) past a.
  const way = Math.sign(line.sweep)
  const turn = 2 * Math.PI
  const t = ((((Math.atan2(p.z - line.center.z, p.x - line.center.x) - line.start) * way) % turn) + turn) % turn
  const sweep = Math.abs(line.sweep)
  return t <= sweep || (t - sweep) * line.radius <= room || (turn - t) * line.radius <= room
}

const close = (line: Line, p: Vec2): boolean => off(line, p) <= line.reach + EDGE

/** The line's direction at a point on it. */
function heading(line: Line, p: Vec2): Vec2 {
  if (line.kind === 'straight') return line.u
  const r = gap(p, line.center) || 1
  return { x: -(p.z - line.center.z) / r, z: (p.x - line.center.x) / r }
}

/** Where two lines (or circles) meet. */
function meetings(one: Line, two: Line): Vec2[] {
  if (one.kind === 'straight' && two.kind === 'straight') {
    const turn = cross(one.u, two.u)
    if (Math.abs(turn) <= EDGE) return []
    const s = cross(sub(two.a, one.a), two.u) / turn
    return [{ x: one.a.x + s * one.u.x, z: one.a.z + s * one.u.z }]
  }
  if (one.kind === 'circle' && two.kind === 'straight') return meetings(two, one)
  if (one.kind === 'straight' && two.kind === 'circle') {
    const f = foot(one, two.center)
    const h = gap(f, two.center)
    if (h > two.radius) return []
    const k = Math.sqrt(two.radius * two.radius - h * h)
    return [
      { x: f.x + k * one.u.x, z: f.z + k * one.u.z },
      { x: f.x - k * one.u.x, z: f.z - k * one.u.z },
    ]
  }
  if (one.kind !== 'circle' || two.kind !== 'circle') return []
  const d = gap(one.center, two.center)
  if (d <= SAME || d > one.radius + two.radius || d < Math.abs(one.radius - two.radius)) return []
  const along = (one.radius * one.radius - two.radius * two.radius + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, one.radius * one.radius - along * along))
  const u = { x: (two.center.x - one.center.x) / d, z: (two.center.z - one.center.z) / d }
  const m = { x: one.center.x + along * u.x, z: one.center.z + along * u.z }
  return [
    { x: m.x - h * u.z, z: m.z + h * u.x },
    { x: m.x + h * u.z, z: m.z - h * u.x },
  ]
}

/** Two lines that lie on one another (a wall over a wall, or two walls end to end): one line. */
function same(one: Line, two: Line): boolean {
  if (one.kind === 'straight' && two.kind === 'straight') return Math.abs(cross(one.u, two.u)) <= EDGE && off(one, two.a) <= EDGE
  if (one.kind === 'circle' && two.kind === 'circle') return gap(one.center, two.center) <= EDGE && Math.abs(one.radius - two.radius) <= EDGE
  return false
}

/**
 * Whether the edge p→q (bowed by `bulge`) runs along the wall: its ends and its middle within the wall's reach of the
 * line, a straight edge by a straight wall no more than CROSS_TURN off parallel, and beside the wall itself for some
 * of its length (not only beyond its end).
 */
function runsAlong(line: Line, p: Vec2, q: Vec2, bulge: number): boolean {
  const curve = { a: p, b: q, bulge }
  const length = arcLength(curve)
  if (length <= SAME) return false
  if (!close(line, p) || !close(line, q) || !close(line, pointAt(curve, length / 2))) return false
  if (line.kind === 'straight') {
    if (Math.abs(bulge) <= STILL && Math.abs(cross(line.u, { x: (q.x - p.x) / length, z: (q.z - p.z) / length })) > CROSS_TURN) return false
    const [sp, sq] = [dot(sub(p, line.a), line.u), dot(sub(q, line.a), line.u)]
    return Math.min(Math.max(sp, sq), line.length) - Math.max(Math.min(sp, sq), 0) > SAME
  }
  for (let k = 0; k <= 8; k++) if (within(line, pointAt(curve, (length * k) / 8), 0)) return true
  return false
}

/** How far the edge strays from the line: the most of its ends' and its middle's distances. */
function stray(line: Line, p: Vec2, q: Vec2, bulge: number): number {
  const curve = { a: p, b: q, bulge }
  return Math.max(off(line, p), off(line, q), off(line, pointAt(curve, arcLength(curve) / 2)))
}

/**
 * Where a point goes, given the lines its edges run along and those it already lies on: the foot on the line when they
 * are all one line; else where they cross (more than CROSS_TURN apart, within twice the wider reach of it, on every
 * one of them, the nearest such). Null when they do not meet so: the part keeps its points.
 */
function settle(p: Vec2, lines: readonly Line[]): Vec2 | null {
  const distinct: Line[] = []
  for (const line of lines) if (!distinct.some((one) => same(one, line))) distinct.push(line)
  if (distinct.length === 1) return foot(distinct[0], p)
  let corner: Vec2 | null = null
  for (let i = 0; i < distinct.length; i++) {
    for (let j = i + 1; j < distinct.length; j++) {
      const limit = 2 * Math.max(distinct[i].reach, distinct[j].reach) + EDGE
      for (const x of meetings(distinct[i], distinct[j])) {
        if (gap(x, p) > limit || Math.abs(cross(heading(distinct[i], x), heading(distinct[j], x))) <= CROSS_TURN) continue
        if (distinct.some((line) => off(line, x) > EDGE)) continue
        if (!corner || gap(x, p) < gap(corner, p)) corner = x
      }
    }
  }
  return corner
}

/**
 * The bulge that bows the moved edge p→q along the circle both now lie on, on the side it bowed before: the arc of the
 * circle through the foot of its old middle. Null when that arc is more than a half circle (an edge near a half circle
 * whose ends moved unevenly), which no edge may be: the part keeps its points.
 */
function bowOn(line: Line & { kind: 'circle' }, p: Vec2, q: Vec2, oldMiddle: Vec2): number | null {
  const chord = gap(p, q)
  const rest = Math.sqrt(Math.max(0, line.radius * line.radius - (chord * chord) / 4))
  // Positive bows to the chord's left (walls/arc.ts).
  const left = { x: (q.z - p.z) / chord, z: -(q.x - p.x) / chord }
  const middle = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }
  const way = Math.sign(dot(sub(foot(line, oldMiddle), middle), left))
  if (way === 0) return null
  // A chord through the centre (to float noise): a half circle, exactly.
  if (rest <= SAME) return (way * chord) / 2
  // The arc on the centre's side of the chord is the longer one, past a half circle.
  if (way * dot(sub(line.center, middle), left) > 0) return null
  return way * (line.radius - rest)
}

/** Whether the moved points still make the part: no point on its neighbour, and an outline that was simple still is. */
function stillWhole(before: readonly Vec2[], after: readonly Vec2[], closed: boolean): boolean {
  const count = after.length
  for (let i = 0; i < (closed ? count : count - 1); i++) if (gap(after[i], after[(i + 1) % count]) <= SAME) return false
  if (!closed || count < 3) return true
  return !isSimplePolygon(before) || isSimplePolygon(after)
}

/** One moved point: which part, which point, where it was and where it went (for tests and the proof). */
export interface MovedPoint {
  kind: 'floors' | 'voids' | 'roofs' | 'railings'
  id: Id
  index: number
  from: Vec2
  to: Vec2
}

interface Part {
  id: Id
  levelId: Id
  nodes: Vec2[]
  bulges?: number[]
}

/**
 * The part's points moved (SPEC v42 O1), with its bulges where an edge now bows along a curved wall; null when nothing
 * moves, or when the moved points would not make the part (it keeps all of its own).
 */
function moved(part: Part, lines: readonly Line[], closed: boolean): { nodes: Vec2[]; bulges?: number[] } | null {
  const n = part.nodes.length
  const bulgeOf = (e: number) => part.bulges?.[e] ?? 0
  const ends = (e: number): [Vec2, Vec2] => [part.nodes[e], part.nodes[(e + 1) % n]]
  // Each edge's one line: the nearest of the walls it runs along.
  const along = Array.from({ length: closed ? n : n - 1 }, (_, e): Line | null => {
    const [p, q] = ends(e)
    const by = lines.filter((line) => runsAlong(line, p, q, bulgeOf(e)))
    return by.length ? by.reduce((best, line) => (stray(line, p, q, bulgeOf(e)) < stray(best, p, q, bulgeOf(e)) ? line : best)) : null
  })
  if (along.every((line) => line === null)) return null
  const nodes: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const p = part.nodes[i]
    const before = closed ? along[(i - 1 + n) % n] : i > 0 ? along[i - 1] : null
    const after = closed || i < n - 1 ? along[i] : null
    const mine = [before, after].filter((line): line is Line => line !== null)
    if (!mine.length) {
      nodes.push(p)
      continue
    }
    // A point already on a wall's line never leaves it: it goes where that line meets its edges' (or nowhere).
    const on = lines.filter((line) => off(line, p) <= EDGE && within(line, p))
    const to = settle(p, [...mine, ...on])
    if (!to) return null
    nodes.push(to)
  }
  if (!nodes.some((to, i) => gap(to, part.nodes[i]) > STILL) || !stillWhole(part.nodes, nodes, closed)) return null
  if (!part.bulges) return { nodes }
  const bulges: number[] = []
  for (const [e, bulge] of part.bulges.entries()) {
    const line = along[e]
    if (line?.kind !== 'circle' || Math.abs(bulge) <= STILL) {
      bulges.push(bulge)
      continue
    }
    const [p, q] = ends(e)
    const curve = { a: p, b: q, bulge }
    const bow = bowOn(line, nodes[e], nodes[(e + 1) % n], pointAt(curve, arcLength(curve) / 2))
    if (bow === null) return null
    bulges.push(bow)
  }
  return { nodes, bulges }
}

/**
 * Moves, in place, the floors', voids', roofs' and railings' edges that run along a wall on their level or the levels
 * just below and above onto its line (SPEC v42 O1). A part whose moved points would not make it keeps all of its own.
 * Returns the points moved.
 */
export function pointsOntoWallLines(doc: HouseDoc): MovedPoint[] {
  const order = new Map(doc.levels.map((level, i) => [level.id, i]))
  const byLevel = new Map<number, Line[]>()
  for (const wall of Object.values(doc.walls)) {
    const at = order.get(wall.levelId)
    const line = at === undefined ? null : lineOf(wall)
    if (at === undefined || !line) continue
    byLevel.set(at, [...(byLevel.get(at) ?? []), line])
  }
  const linesBeside = (levelId: Id): Line[] => {
    const at = order.get(levelId)
    if (at === undefined) return []
    return [at - 1, at, at + 1].flatMap((i) => byLevel.get(i) ?? [])
  }
  const all: MovedPoint[] = []
  const parts = [
    ['floors', Object.values(doc.floors), true],
    ['voids', Object.values(doc.voids), true],
    ['roofs', Object.values(doc.roofs), true],
    ['railings', Object.values(doc.railings), false],
  ] as const
  for (const [kind, list, closed] of parts) {
    for (const part of list as readonly Part[]) {
      const lines = linesBeside(part.levelId)
      const next = lines.length ? moved(part, lines, closed) : null
      if (!next) continue
      next.nodes.forEach((to, index) => {
        if (gap(to, part.nodes[index]) > STILL) all.push({ kind, id: part.id, index, from: part.nodes[index], to })
      })
      part.nodes = next.nodes
      if (next.bulges) part.bulges = next.bulges
    }
  }
  return all
}
