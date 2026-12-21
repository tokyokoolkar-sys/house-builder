// v48 (SPEC v48 rules 18, 19): where a floor's (or a roof's) followers stand: its free edges, those no wall runs along,
// joined where they meet into lines that keep their curves; an outline free all round is one loop.
import { distance, pointInPolygon } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import { edgeOf } from '../roofs/outline'
import { curveRuns, type Run } from '../voids/railing'
import { arcLength, pointAt, subBulge } from '../walls/arc'
import { footprintRing } from '../walls/footprintRing'
import { remembered, wallsNear, type Box } from './clearOfWalls'
import type { Outline } from './path'

/** A free line: open, going the outline's way, or the whole outline as a loop; for each of its edges, the outline's. */
export interface FreeLine {
  line: Outline
  closed: boolean
  edges: number[]
}

/** nearer than this two run ends are one point */
const JOINED = 1e-6
/** a cut of a line shorter than this (m) is none */
const CUT = 1e-9

/** The outline's free lines: its runs no wall runs along, chained where one ends as the next begins, curves kept. */
export function freeLines(outline: Outline, walls: readonly Wall[]): FreeLine[] {
  const runs: { run: Run; edge: number }[] = outline.nodes.flatMap((_, i) => curveRuns(edgeOf(outline.nodes, outline.bulges, i), walls).map((run) => ({ run, edge: i })))
  const chains: (Outline & { edges: number[] })[] = []
  for (const { run, edge } of runs) {
    const last = chains.at(-1)
    const end = last?.nodes.at(-1)
    if (last && end && distance(end, run[0]) < JOINED) {
      last.nodes.push({ ...run[1] })
      last.bulges.push(run[2] ?? 0)
      last.edges.push(edge)
    } else chains.push({ nodes: [{ ...run[0] }, { ...run[1] }], bulges: [run[2] ?? 0], edges: [edge] })
  }
  if (chains.length === 0) return []
  const first = chains[0]
  const last = chains[chains.length - 1]
  const meets = distance(last.nodes[last.nodes.length - 1], first.nodes[0]) < JOINED
  // Free all round: the outline itself, as a loop.
  if (chains.length === 1 && meets) return [{ line: { nodes: first.nodes.slice(0, -1), bulges: first.bulges }, closed: true, edges: first.edges }]
  // A line through the outline's first point: its last chain runs on into its first.
  if (meets) {
    chains.pop()
    chains[0] = { nodes: [...last.nodes, ...first.nodes.slice(1)], bulges: [...last.bulges, ...first.bulges], edges: [...last.edges, ...first.edges] }
  }
  return chains.map(({ nodes, bulges, edges }) => ({ line: { nodes, bulges }, closed: false, edges }))
}

/** The edge from node i to i + 1 of an open line, as a curve. */
const edgeAt = (line: Outline, i: number) => ({ a: line.nodes[i], b: line.nodes[i + 1], bulge: line.bulges[i] ?? 0 })

/**
 * The open line with `by` metres taken off each end, measured along it (a curve along its arc), so a post at a free
 * line's end stands clear of the wall it meets; a line just twice that long keeps its middle point. Null when it is
 * shorter: no post fits between the walls at its ends.
 */
export function shortened(line: Outline, by: number): Outline | null {
  return between(line, by, lengthOf(line) - by)
}

/** An open line's length, metres (a curve along its arc). */
export const lengthOf = (line: Outline) => line.nodes.slice(0, -1).reduce((sum, _, i) => sum + arcLength(edgeAt(line, i)), 0)

/** The point halfway along an open line. */
export const middleOf = (line: Outline): Vec2 => {
  const half = lengthOf(line) / 2
  return { ...between(line, half, half)!.nodes[0] }
}

/** The stretch of an open line from `from` to `to` metres along it (a curve along its arc); null when `to` comes first. */
function between(line: Outline, from: number, to: number): Outline | null {
  const edges = line.nodes.slice(0, -1).map((_, i) => edgeAt(line, i))
  const lengths = edges.map(arcLength)
  if (to < from - CUT) return null
  const nodes: Vec2[] = []
  const bulges: number[] = []
  let start = 0
  edges.forEach((edge, i) => {
    const end = start + lengths[i]
    const [a, b] = [Math.max(from, start) - start, Math.min(to, end) - start]
    // A line just long enough is its middle point, as a line of no length.
    const point = to - from <= CUT && from >= start - CUT && from <= end + CUT
    if (b - a > CUT || (point && nodes.length === 0)) {
      const at = (d: number) => (d <= CUT ? { ...edge.a } : d >= lengths[i] - CUT ? { ...edge.b } : pointAt(edge, d))
      if (nodes.length === 0) nodes.push(at(a))
      nodes.push(at(Math.max(a, b)))
      bulges.push(edge.bulge === 0 || b - a <= CUT ? 0 : subBulge(edge, a, b))
    }
    start = end
  })
  return nodes.length ? { nodes, bulges } : null
}

/** The point list of a loop closed back onto its start, as a screen along it is drawn. */
export const closedLine = (loop: Outline): Outline => ({ nodes: [...loop.nodes, { ...loop.nodes[0] }], bulges: loop.bulges.slice(0, loop.nodes.length) })


/** metres between the points a line is read at for the walls crossing it */
const READ = 0.05
/** halvings that find where a wall's reach begins between two reads (READ / 2^30: well under the micrometre parts are tidied to) */
const HALVINGS = 30

/** The point `s` metres along an open line. */
function along(line: Outline, s: number): Vec2 {
  let start = 0
  for (let i = 0; i < line.nodes.length - 1; i++) {
    const edge = edgeAt(line, i)
    const length = arcLength(edge)
    if (s <= start + length || i === line.nodes.length - 2) return pointAt(edge, Math.max(0, Math.min(length, s - start)))
    start += length
  }
  return { ...line.nodes[0] }
}

const toSegment = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2))
  return distance(p, { x: a.x + t * dx, z: a.z + t * dz })
}

/** The stretches of an open line a wall's footprint reaches within `clear` of, [from, to] metres along it, in order. */
function reachedOn(open: Outline, rings: readonly Vec2[][], clear: number): [number, number][] {
  const total = lengthOf(open)
  const reads = Math.max(1, Math.ceil(total / READ))
  const blocked = (p: Vec2) => rings.some((ring) => pointInPolygon(p, ring) || ring.some((a, i) => toSegment(p, a, ring[(i + 1) % ring.length]) < clear - 1e-9))
  const hit = Array.from({ length: reads + 1 }, (_, k) => blocked(along(open, (total * k) / reads)))
  // Where the reach begins or ends between read k and read k + 1, to HALVINGS halvings, on its clear side.
  const turn = (k: number) => {
    let [lo, hi] = [(total * k) / reads, (total * (k + 1)) / reads]
    for (let n = 0; n < HALVINGS; n++) {
      const mid = (lo + hi) / 2
      if (blocked(along(open, mid)) === hit[k]) lo = mid
      else hi = mid
    }
    return hit[k] ? hi : lo
  }
  const reached: [number, number][] = []
  for (let k = 0; k <= reads; k++) {
    if (!hit[k] || (k > 0 && hit[k - 1])) continue
    let end = k
    while (end < reads && hit[end + 1]) end++
    reached.push([k === 0 ? 0 : turn(k - 1), end === reads ? total : turn(end)])
  }
  return reached
}

/**
 * v49 (round 1 Q4): a post row's line in its stretches clear of the walls that cross it (rather than run along it): a
 * post's centre keeps `clear` (half its width) off each such wall's footprint. On an open line a wall reaching one of
 * its ends is left as it is (shortened keeps the ends clear of the walls they meet); a loop is cut wherever a wall
 * reaches it, the stretch through its first point one line. The line itself when no wall reaches it; none when walls
 * reach all of it.
 */
export function clearOfCrossings(line: Outline, closed: boolean, walls: readonly Wall[], clear: number): { line: Outline; closed: boolean }[] {
  const open = closed ? closedLine(line) : line
  const box = open.nodes.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.z), Math.max(b[2], p.x), Math.max(b[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])
  // A curve bows at most half its chord past it (a half circle): the box grown by the longest edge covers every curve.
  const grow = clear + Math.max(0, ...open.nodes.slice(1).map((p, i) => distance(p, open.nodes[i])))
  const rings = wallsNear(walls, box as Box, grow).map((wall) => footprintRing(wall))
  if (rings.length === 0) return [{ line, closed }]
  return remembered(crossed, JSON.stringify([line, closed, rings, clear]), () => cutAtCrossings(line, closed, open, rings, clear))
}

const crossed = new Map<string, { line: Outline; closed: boolean }[]>()

function cutAtCrossings(line: Outline, closed: boolean, open: Outline, rings: readonly Vec2[][], clear: number): { line: Outline; closed: boolean }[] {
  const total = lengthOf(open)
  const reached = reachedOn(open, rings, clear)
  if (reached.length === 0) return [{ line, closed }]
  if (!closed) {
    const cuts = reached.filter(([from, to]) => from > 0 && to < total)
    return cuts.length ? stretchesBetween(open, cuts) : [{ line, closed }]
  }
  if (reached.length === 1 && reached[0][0] === 0 && reached[0][1] === total) return []
  // Opened where no wall reaches (its first point, else the middle of the first gap), so every reached stretch lies
  // inside the line.
  const start = reached[0][0] > 0 ? 0 : (reached[0][1] + (reached[1]?.[0] ?? total)) / 2
  const tail = between(open, start, total)
  const head = start > 0 ? between(open, 0, start) : null
  const turned: Outline = tail && head ? { nodes: [...tail.nodes, ...head.nodes.slice(1)], bulges: [...tail.bulges, ...head.bulges] } : open
  const cuts = reachedOn(turned, rings, clear).filter(([from, to]) => from > 0 && to < total)
  const pieces = stretchesBetween(turned, cuts)
  // The stretch after the last cut runs on through the loop's start into the stretch before the first.
  const [first, ...rest] = pieces
  const last = rest.pop()
  if (!first || !last) return pieces
  return [...rest, { line: { nodes: [...last.line.nodes, ...first.line.nodes.slice(1)], bulges: [...last.line.bulges, ...first.line.bulges] }, closed: false }]
}

/** The stretches of an open line before, between and after the cuts [from, to] (in order along it), each open. */
function stretchesBetween(line: Outline, cuts: readonly [number, number][]): { line: Outline; closed: boolean }[] {
  const stops: [number, number][] = [[0, 0], ...cuts, [lengthOf(line), lengthOf(line)]]
  return stops.slice(1).flatMap(([from], i) => {
    const piece = between(line, stops[i][1], from)
    return piece ? [{ line: piece, closed: false }] : []
  })
}
