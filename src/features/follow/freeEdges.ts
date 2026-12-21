// v48 (SPEC v48 rules 18, 19): where a floor's (or a roof's) followers stand: its free edges, those no wall runs along,
// joined where they meet into lines that keep their curves; an outline free all round is one loop.
import { distance } from '../../core/geometry'
import type { Wall } from '../../core/types'
import { edgeOf } from '../roofs/outline'
import { curveRuns, type Run } from '../voids/railing'
import { arcLength, pointAt, subBulge } from '../walls/arc'
import type { Outline } from './path'

/** A free line: open, going the outline's way, or the whole outline as a loop; for each of its edges, the outline's. */
export interface FreeLine {
  line: Outline
  closed: boolean
  edges: number[]
}

/** nearer than this two run ends are one point */
const JOINED = 1e-6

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
 * The open line with `by` metres taken off each end, along its first and last edges (a curve along its arc); left as it
 * is at an end whose edge is no longer than that. A post at a free line's end then stands clear of the wall it meets.
 */
export function shortened(line: Outline, by: number): Outline {
  const nodes = line.nodes.map((p) => ({ ...p }))
  const bulges = [...line.bulges]
  const last = nodes.length - 2
  const firstLength = arcLength(edgeAt(line, 0))
  const lastLength = arcLength(edgeAt(line, last))
  // One edge: both cuts on it, when it has the length for both.
  const single = last === 0
  if (single ? firstLength > 2 * by : firstLength > by) {
    const edge = edgeAt(line, 0)
    const to = single ? firstLength - by : firstLength
    nodes[0] = pointAt(edge, by)
    if (single) nodes[1] = pointAt(edge, to)
    bulges[0] = edge.bulge === 0 ? 0 : subBulge(edge, by, to)
    if (single) return { nodes, bulges }
  }
  if (!single && lastLength > by) {
    const edge = edgeAt(line, last)
    nodes[last + 1] = pointAt(edge, lastLength - by)
    bulges[last] = edge.bulge === 0 ? 0 : subBulge(edge, 0, lastLength - by)
  }
  return { nodes, bulges }
}

/** The point list of a loop closed back onto its start, as a screen along it is drawn. */
export const closedLine = (loop: Outline): Outline => ({ nodes: [...loop.nodes, { ...loop.nodes[0] }], bulges: loop.bulges.slice(0, loop.nodes.length) })

