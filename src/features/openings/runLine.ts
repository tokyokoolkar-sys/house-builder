// v44 (SPEC v44 D2): the line an opening is drawn along: its own wall's, or its run's across the walls it runs on to.
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { arcOf } from '../walls/arc'
import { alongStations, wallLeftNormalAt, wallPointAt, wallTangentAt } from '../walls/wallMath'
import { localAt, runAt, standingOf, type Segment } from './runs'

/** A line in the run's metres (the anchor's a at 0, along its a→b), carried on straight or round past its ends. */
export interface Line {
  pointAt(s: number): Vec2
  tangentAt(s: number): Vec2
  leftNormalAt(s: number): Vec2
  /** where a piece from `from` to `to` is sampled, ends included: each wall's own stations, so the walls meet it */
  stations(from: number, to: number): number[]
}

const wallLines = new WeakMap<Wall, Line>()

/** A wall's own line; the same object for the same wall, so what is drawn along it is not drawn again. */
export function wallLine(wall: Wall): Line {
  const known = wallLines.get(wall)
  if (known) return known
  const line: Line = {
    pointAt: (s) => wallPointAt(wall, s),
    tangentAt: (s) => wallTangentAt(wall, s),
    leftNormalAt: (s) => wallLeftNormalAt(wall, s),
    stations: (from, to) => alongStations(wall, from, to),
  }
  wallLines.set(wall, line)
  return line
}

/** a joint's slack: the run's walls meet within a millimetre */
const EPS = 1e-6

/** The wall of the run a point is on; before the first or past the last, the end one, carried on. */
function segmentAt(segments: readonly Segment[], s: number): Segment {
  return segments.find((seg) => s >= seg.from - EPS && s <= seg.to + EPS) ?? (s < segments[0].from ? segments[0] : segments[segments.length - 1])
}

/** A run's line; a run of its one wall is that wall's own line, exactly. */
export function runLine(segments: readonly Segment[]): Line {
  const [first] = segments
  if (segments.length === 1 && !first.reversed && first.from === 0) return wallLine(first.wall)
  const tangentAt = (s: number): Vec2 => {
    const seg = segmentAt(segments, s)
    const t = wallTangentAt(seg.wall, localAt(seg, s))
    return seg.reversed ? { x: -t.x + 0, z: -t.z + 0 } : t
  }
  return {
    pointAt: (s) => {
      const seg = segmentAt(segments, s)
      return wallPointAt(seg.wall, localAt(seg, s))
    },
    tangentAt,
    leftNormalAt: (s) => {
      const t = tangentAt(s)
      return { x: t.z + 0, z: -t.x + 0 }
    },
    stations: (from, to) => {
      const all = [from, to]
      segments.forEach((seg, i) => {
        // The end walls carry the stretch past the run's ends.
        const lo = Math.max(from, i === 0 ? -Infinity : seg.from)
        const hi = Math.min(to, i === segments.length - 1 ? Infinity : seg.to)
        if (hi - lo <= EPS) return
        const [p, q] = [localAt(seg, lo), localAt(seg, hi)]
        for (const local of alongStations(seg.wall, Math.min(p, q), Math.max(p, q))) all.push(runAt(seg, local))
      })
      all.sort((p, q) => p - q)
      // A joint is one station, read once; none falls outside the piece.
      return all.filter((s, i) => s >= from - EPS && s <= to + EPS && (i === 0 || s - all[i - 1] > EPS))
    },
  }
}

/** Whether a run is one straight line: every wall straight and running the same way (a split, not a bend). */
export function isStraightRun(segments: readonly Segment[]): boolean {
  if (segments.some((seg) => arcOf(seg.wall))) return false
  const line = runLine(segments)
  const t = line.tangentAt(segments[0].from)
  return segments.every((seg) => {
    const u = line.tangentAt((seg.from + seg.to) / 2)
    return Math.abs(t.x * u.z - t.z * u.x) <= 1e-9 && t.x * u.x + t.z * u.z > 0
  })
}

export interface DrawnLine {
  line: Line
  straight: boolean
}

/** The last line read for each opening, by its own wall, with the run it was read from. */
const runLines = new WeakMap<Wall, Map<Id, { run: readonly Segment[]; drawn: DrawnLine }>>()

const sameRun = (p: readonly Segment[], q: readonly Segment[]) =>
  p.length === q.length && p.every((seg, i) => seg.wall === q[i].wall && seg.from === q[i].from && seg.to === q[i].to && seg.reversed === q[i].reversed)

/**
 * The line of the walls of its own storey an opening's span lies on, and whether it is straight; its own wall's when it
 * lies on that alone (or on none). The same object while those walls are the same, so a drag elsewhere draws nothing of
 * it again.
 */
export function openingLine(doc: HouseDoc, opening: Opening): DrawnLine | null {
  const wall = doc.walls[opening.wallId]
  if (!wall) return null
  const standing = standingOf(doc, opening)
  // Only the walls under the span: the run is read 10 cm past it, and a curve just past a window's end is not its line.
  const under = new Set(standing.carriers.filter((c) => c.storey === 0).map((c) => c.wall.id))
  const run = (standing.runs[0] ?? []).filter((seg) => under.has(seg.wall.id))
  if (!run.length || (run.length === 1 && run[0].wall === wall)) return { line: wallLine(wall), straight: !arcOf(wall) }
  const onWall = runLines.get(wall) ?? new Map<Id, { run: readonly Segment[]; drawn: DrawnLine }>()
  runLines.set(wall, onWall)
  const known = onWall.get(opening.id)
  if (known && sameRun(known.run, run)) return known.drawn
  const drawn = { line: runLine(run), straight: isStraightRun(run) }
  onWall.set(opening.id, { run, drawn })
  return drawn
}
