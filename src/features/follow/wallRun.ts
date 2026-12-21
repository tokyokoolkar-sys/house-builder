// v48 (SPEC v48 rule 16; DECISIONS v48 round 2 Q1): the walls a wall follower stands along, and the face it stands
// out from. "This wall" is the wall and those carrying on its line or circle through a junction whose other walls all
// leave on the far face (a partition drawn against it splits it into pieces, its face stays one); "Whole run" also
// turns corners where exactly two walls meet. Pure.
import { wallTop, wallsOnLevel } from '../../core/levels'
import type { HouseDoc, Side, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, arcOf, tangentAt } from '../walls/arc'
import { pointKey, samePoint } from '../walls/planar'
import { opposite } from '../walls/thickness'
import type { Outline } from './path'

/** A wall of the run, and whether the run goes along it from b to a. */
export interface RunPiece {
  wall: Wall
  reversed: boolean
}

/** The run's walls in the source's own direction (a to b); a run round a closed loop starts at the source. */
export interface Run {
  pieces: RunPiece[]
  /** true when the run came round to where it started */
  closed: boolean
}

/** Where a piece of the run ends, going its way, and its heading there. */
function endOf({ wall, reversed }: RunPiece): { at: Vec2; heading: Vec2 } {
  if (!reversed) return { at: wall.b, heading: tangentAt(wall, arcLength(wall)) }
  const t = tangentAt(wall, 0)
  return { at: wall.a, heading: { x: -t.x, z: -t.z } }
}

/** A wall leaving `at`: its heading from there, and whether the run would go along it from b to a. */
function leaving(wall: Wall, at: Vec2): { heading: Vec2; reversed: boolean } {
  if (samePoint(wall.a, at)) return { heading: tangentAt(wall, 0), reversed: false }
  const t = tangentAt(wall, arcLength(wall))
  return { heading: { x: -t.x, z: -t.z }, reversed: true }
}

/** The piece as the run goes: a and b swapped, and the bulge turned, when it goes b to a. */
const oriented = ({ wall, reversed }: RunPiece): Pick<Wall, 'a' | 'b' | 'bulge'> => (reversed ? { a: wall.b, b: wall.a, bulge: -wall.bulge } : wall)

type Edge = Pick<Wall, 'a' | 'b' | 'bulge'>

/** Whether `q`, starting where `p` ends, carries on its line or circle the same way round. */
function continuing(p: Edge, q: Edge): boolean {
  const [one, two] = [arcOf(p), arcOf(q)]
  if (!one !== !two) return false
  if (one && two) {
    const close = (x: number, y: number) => Math.abs(x - y) < 1e-6 * Math.max(1, one.radius)
    return close(one.radius, two.radius) && close(one.center.x, two.center.x) && close(one.center.z, two.center.z) && Math.sign(one.sweep) === Math.sign(two.sweep)
  }
  const t = tangentAt(p, arcLength(p))
  const u = tangentAt(q, 0)
  return Math.abs(t.x * u.z - t.z * u.x) < 1e-9 && t.x * u.x + t.z * u.z > 0
}

/** Whether `next` carries on the line or circle of `piece` past their shared point. */
const carriesOn = (piece: RunPiece, next: RunPiece): boolean => continuing(oriented(piece), oriented(next))

/** The one edge over `p` then `q` when they carry on one line, or one circle no further than a half circle; else null. */
function joined(p: Edge, q: Edge): number | null {
  if (!continuing(p, q)) return null
  const [one, two] = [arcOf(p), arcOf(q)]
  if (!one || !two) return 0
  const sweep = one.sweep + two.sweep
  return Math.abs(sweep) > Math.PI - 1e-9 ? null : Math.sign(sweep) * one.radius * (1 - Math.cos(sweep / 2))
}

/**
 * The line with each stretch of edges carrying on one line or circle, their faces as far out, made one edge: a wall
 * split where a partition meets it lays the same part as before (rule 16). A loop's first and last edges stay apart.
 */
export function joinedEdges(line: Outline, distances: readonly number[], closed: boolean): { line: Outline; distances: number[] } {
  const count = closed ? line.nodes.length : line.nodes.length - 1
  const nodes = [{ ...line.nodes[0] }]
  const bulges: number[] = []
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const edge = { a: line.nodes[i], b: line.nodes[(i + 1) % line.nodes.length], bulge: line.bulges[i] ?? 0 }
    const last = bulges.length - 1
    const one = last >= 0 && Math.abs(out[last] - distances[i]) < 1e-9 ? joined({ a: nodes[last], b: nodes[last + 1], bulge: bulges[last] }, edge) : null
    if (one !== null) {
      nodes[last + 1] = { ...edge.b }
      bulges[last] = one
      continue
    }
    nodes.push({ ...edge.b })
    bulges.push(edge.bulge)
    out.push(distances[i])
  }
  if (closed) nodes.pop()
  return { line: { nodes, bulges }, distances: out }
}

/** Which side of a heading a direction leaves to, with the left normal (z, -x). */
function sideOf(heading: Vec2, direction: Vec2): Side | null {
  const across = direction.x * heading.z - direction.z * heading.x
  return Math.abs(across) < 1e-9 ? null : across > 0 ? 'left' : 'right'
}

/** The walls ending at each point (planar pointKey), so a step of the walk looks up only the walls at its end. */
type Ends = Map<string, Wall[]>

/**
 * Each level's wall ends, made once for all the runs a settle walks (its walls do not change meanwhile): pass one
 * `new Map()` to every wallRun of one house.
 */
export type WallEnds = Map<string, Ends>

function endsOf(walls: readonly Wall[]): Ends {
  const ends: Ends = new Map()
  for (const wall of walls) {
    for (const key of new Set([pointKey(wall.a), pointKey(wall.b)])) {
      const here = ends.get(key)
      if (here) here.push(wall)
      else ends.set(key, [wall])
    }
  }
  return ends
}

/** The next piece past the end of `piece`, the run's face on `side`; null where the run stops. */
function nextPiece(ends: Ends, piece: RunPiece, side: Side, whole: boolean): RunPiece | null {
  const { at, heading } = endOf(piece)
  const others = (ends.get(pointKey(at)) ?? []).filter((w) => w.id !== piece.wall.id)
  if (others.length === 0) return null
  const carrying = others.map((wall) => ({ wall, reversed: leaving(wall, at).reversed })).filter((next) => carriesOn(piece, next))
  if (carrying.length === 1) {
    // Every other wall there must leave on the far face: a wall leaving on the run's face would stand in its way.
    const branches = others.filter((w) => w.id !== carrying[0].wall.id)
    if (branches.every((w) => sideOf(heading, leaving(w, at).heading) === opposite(side))) return carrying[0]
    return null
  }
  // A corner: exactly two walls meet.
  if (whole && others.length === 1) return { wall: others[0], reversed: leaving(others[0], at).reversed }
  return null
}

/** The piece going the other way: its b to its a. */
const turned = (piece: RunPiece): RunPiece => ({ wall: piece.wall, reversed: !piece.reversed })

/**
 * The run of a wall for a follower on its face `side` (SPEC v48 rule 16): onward from its b, then back from its a, as
 * far as it carries on (or, `whole`, also round corners where two walls meet). On the wall's own level only.
 */
export function wallRun(doc: HouseDoc, source: Wall, side: Side, whole: boolean, known: WallEnds = new Map()): Run {
  let ends = known.get(source.levelId)
  if (!ends) known.set(source.levelId, (ends = endsOf(wallsOnLevel(doc, source.levelId))))
  const first: RunPiece = { wall: source, reversed: false }
  const seen = new Set([source.id])
  const ahead: RunPiece[] = []
  for (let piece = first; ; ) {
    const next = nextPiece(ends, piece, side, whole)
    if (!next) break
    if (seen.has(next.wall.id)) return { pieces: [first, ...ahead], closed: next.wall.id === source.id }
    seen.add(next.wall.id)
    ahead.push(next)
    piece = next
  }
  // Backward from a: the run going the other way has the face on the other side of its heading.
  const behind: RunPiece[] = []
  for (let piece = turned(first); ; ) {
    const next = nextPiece(ends, piece, opposite(side), whole)
    if (!next || seen.has(next.wall.id)) break
    seen.add(next.wall.id)
    behind.push(next)
    piece = next
  }
  return { pieces: [...behind.reverse().map(turned), first, ...ahead], closed: false }
}

/** The run's centre line, going its way: points and bends, one edge a piece. */
export function runLine(run: readonly RunPiece[]): Outline {
  const edges = run.map(oriented)
  return { nodes: [...edges.map((e) => ({ ...e.a })), { ...edges[edges.length - 1].b }], bulges: edges.map((e) => e.bulge) }
}

/** Per piece, how far its face on the run's `side` is from its centre line, as a push to the left (negative: right). */
export function faceDistances(run: readonly RunPiece[], side: Side): number[] {
  return run.map(({ wall, reversed }) => {
    const own = reversed ? opposite(side) : side
    return (side === 'left' ? 1 : -1) * wallSides(wall)[own]
  })
}

/** Round 3 Q4: the run's height, its lowest wall top (a wall up to a pitched roof counts at its level's height). */
export const runTop = (doc: HouseDoc, run: readonly RunPiece[]): number => Math.min(...run.map(({ wall }) => wallTop(doc, wall)))
