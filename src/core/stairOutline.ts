// v55 (SPEC v55 rule 5): the one ring round what a stair covers, which is also the hole it cuts upstairs. Its parts are
// rectangles along the axes, so it is worked out on the grid of their edges.
import type { StairLocal } from './stairs'

/** A part on plan, by any two opposite corners. */
export type PlanRect = readonly [StairLocal, StairLocal]

/** a strip of floor between two parts narrower than this is taken in: too narrow to stand on */
const STRIP = 0.6
/** closer than this, two edges are one */
const SAME = 1e-6

/** The parts' edges along one axis, in order, each once. */
function linesOf(values: number[]): number[] {
  values.sort((a, b) => a - b)
  return values.filter((v, i) => i === 0 || v - values[i - 1] > SAME)
}

/** The line a value lies on. */
function lineAt(lines: readonly number[], value: number): number {
  let i = 0
  while (i < lines.length - 1 && lines[i + 1] <= value + SAME) i++
  return i
}

/** Which cells of the grid the stair takes: `across` cells to a row, row upon row. */
interface Cells {
  taken: Uint8Array
  across: number
  rows: number
}

/** Takes in every cell that no way round the outside reaches. */
function takeEnclosed({ taken, across, rows }: Cells): boolean {
  const outside = new Uint8Array(taken.length)
  const open: number[] = []
  const reach = (cell: number) => {
    if (taken[cell] || outside[cell]) return
    outside[cell] = 1
    open.push(cell)
  }
  for (let i = 0; i < across; i++) {
    reach(i)
    reach((rows - 1) * across + i)
  }
  for (let j = 0; j < rows; j++) {
    reach(j * across)
    reach(j * across + across - 1)
  }
  while (open.length > 0) {
    const cell = open.pop()!
    const i = cell % across
    if (i > 0) reach(cell - 1)
    if (i < across - 1) reach(cell + 1)
    if (cell >= across) reach(cell - across)
    if (cell < taken.length - across) reach(cell + across)
  }
  let changed = false
  for (let cell = 0; cell < taken.length; cell++) {
    if (taken[cell] || outside[cell]) continue
    taken[cell] = 1
    changed = true
  }
  return changed
}

/** Takes in, along one line of `count` cells `step` apart, every gap between two taken ones narrower than STRIP. */
function takeStrips(taken: Uint8Array, first: number, step: number, count: number, lines: readonly number[]): boolean {
  let changed = false
  let last = -1
  for (let i = 0; i < count; i++) {
    if (!taken[first + i * step]) continue
    if (last >= 0 && last < i - 1 && lines[i] - lines[last + 1] < STRIP - SAME) {
      for (let k = last + 1; k < i; k++) taken[first + k * step] = 1
      changed = true
    }
    last = i
  }
  return changed
}

/**
 * The outer edge of these parts, with any floor closed in by them and any strip between two of them under STRIP wide
 * taken in, until none is left: one ring without repeated or in-line points, wound as a straight stair's footprint, from
 * the corner nearest `start` on.
 */
export function outlineOf(parts: readonly PlanRect[], start: StairLocal): StairLocal[] {
  const fs = linesOf(parts.flatMap(([p, q]) => [p.f, q.f]))
  const ss = linesOf(parts.flatMap(([p, q]) => [p.s, q.s]))
  const cells: Cells = { taken: new Uint8Array((fs.length - 1) * (ss.length - 1)), across: fs.length - 1, rows: ss.length - 1 }
  const { taken, across, rows } = cells
  for (const [p, q] of parts) {
    const [f0, f1] = [lineAt(fs, Math.min(p.f, q.f)), lineAt(fs, Math.max(p.f, q.f))]
    const [s0, s1] = [lineAt(ss, Math.min(p.s, q.s)), lineAt(ss, Math.max(p.s, q.s))]
    for (let j = s0; j < s1; j++) taken.fill(1, j * across + f0, j * across + f1)
  }
  // Each one can make another: a strip taken in closes in a floor, or leaves a narrower strip beside it.
  let changed = true
  while (changed) {
    changed = takeEnclosed(cells)
    for (let j = 0; j < rows; j++) changed = takeStrips(taken, j * across, 1, across, fs) || changed
    for (let i = 0; i < across; i++) changed = takeStrips(taken, i, across, rows, ss) || changed
  }
  return ringOf(cells, fs, ss, start)
}

/** The boundary of the taken cells, walked once round from the corner nearest `start`, the way a straight stair's runs. */
function ringOf({ taken, across, rows }: Cells, fs: readonly number[], ss: readonly number[], start: StairLocal): StairLocal[] {
  // Every side of a taken cell with no taken one beyond it, by the corner it starts at.
  const wide = across + 1
  const from = new Map<number, { to: number; cell: number }[]>()
  const side = (a: number, b: number, cell: number) => from.set(a, [...(from.get(a) ?? []), { to: b, cell }])
  const isTaken = (i: number, j: number) => i >= 0 && j >= 0 && i < across && j < rows && taken[j * across + i] === 1
  let first = 0
  let near = Infinity
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < across; i++) {
      if (!isTaken(i, j)) continue
      const cell = j * across + i
      const [low, high] = [j * wide + i, (j + 1) * wide + i]
      if (!isTaken(i, j + 1)) side(high, high + 1, cell)
      if (!isTaken(i + 1, j)) side(high + 1, low + 1, cell)
      if (!isTaken(i, j - 1)) side(low + 1, low, cell)
      if (!isTaken(i - 1, j)) side(low, high, cell)
    }
  const at = (corner: number): StairLocal => ({ f: fs[corner % wide], s: ss[Math.floor(corner / wide)] })
  for (const corner of from.keys()) {
    const p = at(corner)
    const off = Math.hypot(p.f - start.f, p.s - start.s)
    if (off < near) [first, near] = [corner, off]
  }
  const corners: number[] = []
  let corner = first
  let cell = -1
  do {
    corners.push(corner)
    const ways = from.get(corner)!
    // Where two cells meet at a corner only, on to the other one: still one ring.
    const way = ways.find((one) => one.cell !== cell) ?? ways[0]
    from.set(corner, ways.filter((one) => one !== way))
    corner = way.to
    cell = way.cell
    // Back at a first corner where two cells meet, the other one's sides are still to be walked.
  } while (corner !== first || from.get(first)!.length > 0)
  // Only where it turns.
  const turns = corners.filter((c, k) => {
    const [before, after] = [at(corners.at(k - 1)!), at(corners[(k + 1) % corners.length])]
    return !((before.f === at(c).f && at(c).f === after.f) || (before.s === at(c).s && at(c).s === after.s))
  })
  return turns.map(at)
}
