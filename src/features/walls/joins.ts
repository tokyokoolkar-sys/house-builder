// How wall ends are cut where walls meet at any angle, straight or curved.
// Everything here is on the x/z plane, seen from above.
import { SLAB_THICKNESS, WALL_THICKNESS } from '../../core/constants'
import { distance } from '../../core/geometry'
import { levelBase, levelIndex, wallTop } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, circleCircle, lineCircle, tangentAt, type Circle } from './arc'
import { TOLERANCE } from './planar'
import { alongX, asOneLevel, isSquare, junctionsOf, wallEnds, type Member } from './wallShape'

/** the points p with nx·p.x + nz·p.z >= min */
export interface HalfPlane {
  nx: number
  nz: number
  min: number
}

/** the points inside every one of these half planes */
export type Region = HalfPlane[]

export interface Join {
  /** how far the footprint runs past the end, straight on */
  reach: number
  /** cuts for that stretch past the end */
  past: HalfPlane[]
  /** cuts for the wall itself, within `zone` metres of the end */
  planes: HalfPlane[]
  /** more such cuts, each keeping what lies in any one of its regions */
  unions: Region[][]
  zone: number
}

/** A number is v1's square end: that far past the end, or short of it when negative. */
export type WallEnd = number | Join

const HALF = WALL_THICKNESS / 2
/** a mitred corner reaches at most this far past its junction, then is cut flat */
export const MITRE_LIMIT = 2 * WALL_THICKNESS
/** headings closer than this are the same */
const SAME_HEADING = 1e-6

interface End extends Member {
  point: Vec2
  /** the direction the wall leaves the junction in */
  out: Vec2
  /** how that direction turns on the way: positive towards positive cross */
  curvature: number
  length: number
  /** the half plane beyond the wall's other end, when no wall carries on from there */
  beyondFree: HalfPlane | null
}

const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.z * q.z
const cross = (p: Vec2, q: Vec2) => p.x * q.z - p.z * q.x
const minus = (p: Vec2, q: Vec2) => ({ x: p.x - q.x, z: p.z - q.z })
const unit = ({ x, z }: Vec2) => {
  const size = Math.hypot(x, z) || 1
  return { x: x / size, z: z / size }
}
/** the unit normal on the side where cross(v, normal) has this sign */
const normalTo = (v: Vec2, side: number) => ({ x: -v.z * side, z: v.x * side })

function endOf({ wall, end }: Member, isFree: boolean): End {
  const length = arcLength(wall)
  const tangent = tangentAt(wall, end === 0 ? 0 : length)
  const arc = arcOf(wall)
  const turning = arc ? Math.sign(arc.sweep) / arc.radius : 0
  // Carrying on past the other end, away from this one.
  const onwards = tangentAt(wall, end === 0 ? length : 0)
  const away = end === 0 ? onwards : { x: -onwards.x, z: -onwards.z }
  return {
    wall,
    end,
    point: end === 0 ? wall.a : wall.b,
    out: end === 0 ? tangent : { x: -tangent.x, z: -tangent.z },
    // Walked from b, an arc turns the other way.
    curvature: end === 0 ? turning : -turning,
    length,
    beyondFree: isFree ? beyond(away, end === 0 ? wall.b : wall.a, 0) : null,
  }
}

/** The side of `of` that `other` leaves on; 0 when they cannot be told apart. */
function sideOf(of: End, other: End): number {
  const turn = cross(of.out, other.out)
  if (Math.abs(turn) > SAME_HEADING) return Math.sign(turn)
  // Straight on is neither side; set off together, the curving tells them apart.
  if (dot(of.out, other.out) < 0) return 0
  const bend = other.curvature - of.curvature
  return Math.abs(bend) > SAME_HEADING ? Math.sign(bend) : 0
}

/** One long face of a wall as an endless line or whole circle. */
type Face = { point: Vec2; dir: Vec2 } | Circle

function face(end: End, side: number): Face {
  const normal = normalTo(end.out, side)
  const point = { x: end.point.x + normal.x * HALF, z: end.point.z + normal.z * HALF }
  const arc = arcOf(end.wall)
  return arc ? { center: arc.center, radius: distance(point, arc.center) } : { point, dir: end.out }
}

function intersections(p: Face, q: Face): Vec2[] {
  if ('dir' in p && 'dir' in q) {
    const denominator = cross(p.dir, q.dir)
    if (Math.abs(denominator) < SAME_HEADING) return []
    const t = cross(minus(q.point, p.point), q.dir) / denominator
    return [{ x: p.point.x + p.dir.x * t, z: p.point.z + p.dir.z * t }]
  }
  const onLine = (line: { point: Vec2; dir: Vec2 }, circle: Circle) =>
    lineCircle(line.point, { x: line.point.x + line.dir.x, z: line.point.z + line.dir.z }, circle)
  if ('dir' in p) return onLine(p, q as Circle)
  if ('dir' in q) return onLine(q, p)
  return circleCircle(p, q)
}

/** The point nearest `to` among those that lie ahead of it; circles also cross behind. */
function nearestAhead(points: Vec2[], to: Vec2, ahead: (offset: Vec2) => boolean): Vec2 | undefined {
  const sorted = [...points].sort((p, q) => distance(p, to) - distance(q, to))
  return sorted.find((p) => ahead(minus(p, to)))
}

/** The half plane that holds the points at least `min` from `from` in the direction n. */
const beyond = (n: Vec2, from: Vec2, min: number): HalfPlane => ({ nx: n.x, nz: n.z, min: dot(n, from) + min })

/** The half plane bounded by the line through p and q that holds `inside`. */
function planeThrough(p: Vec2, q: Vec2, inside: Vec2): HalfPlane {
  const along = unit(minus(q, p))
  const side = Math.sign(cross(along, minus(inside, p))) || 1
  return beyond(normalTo(along, side), p, 0)
}

const flush = (): Join => ({ reach: 0, past: [], planes: [], unions: [], zone: 0 })

/** Cuts the wall to what lies in any one of these regions. */
function keep(join: Join, anyOf: Region[]): void {
  if (anyOf.length === 1) join.planes.push(...anyOf[0])
  else if (anyOf.length > 1) join.unions.push(anyOf)
}

/**
 * The cut for `end` where it shares a corner with `other`: past the junction
 * along the bisector of their headings, and inside it along the line from the
 * junction to where their inner faces actually meet, which for straight walls is
 * the same line.
 */
function mitre(end: End, other: End): Join {
  const side = sideOf(end, other)
  const join = flush()
  if (side === 0) return join
  const { point, out } = end

  const turn = Math.atan2(Math.abs(cross(out, other.out)), dot(out, other.out))
  // Walls that set off together have no outer corner to fill.
  const cornered = turn > SAME_HEADING
  const tip = cornered ? HALF / Math.tan(turn / 2) : 0
  const bisector = unit(minus(out, other.out))
  join.reach = Math.min(tip, MITRE_LIMIT)
  if (cornered) join.past.push(beyond(bisector, point, 0))
  if (tip > MITRE_LIMIT) {
    // Flat across the corner, where each outer face is at the limit.
    const outwards = unit({ x: -out.x - other.out.x, z: -out.z - other.out.z })
    const edge = normalTo(out, -side)
    const corner = { x: -out.x * MITRE_LIMIT + edge.x * HALF, z: -out.z * MITRE_LIMIT + edge.z * HALF }
    join.past.push(beyond({ x: -outwards.x, z: -outwards.z }, point, -dot(outwards, corner)))
  }

  const inwards = { x: out.x + other.out.x, z: out.z + other.out.z }
  const meets = intersections(face(end, side), face(other, -side))
  const inner = nearestAhead(meets, point, (offset) => dot(offset, inwards) > 0)
  if (inner && distance(inner, point) > TOLERANCE && distance(inner, point) <= Math.min(end.length, other.length) + HALF) {
    // The wall keeps its own side of that line, away from its neighbour.
    join.planes.push(beyond(normalTo(unit(minus(inner, point)), -side), point, 0))
    join.zone = distance(inner, point) + HALF
  } else if (cornered) {
    join.planes.push(beyond(bisector, point, 0))
    join.zone = Math.min(tip, end.length) + HALF
  }
  return join
}

/**
 * Where `end` may stand beside `other`: off the face that looks its way, or past
 * where a short `other` stops. Widens `join.zone` to cover the cut.
 */
function buttAgainst(join: Join, end: End, other: End): Region[] {
  const side = sideOf(other, end)
  if (side === 0) return []
  const near = face(other, side)
  // A face of the stem may meet it level with the junction, or a hair behind, but not far behind.
  const [p, q] = [1, -1].map((s) =>
    nearestAhead(intersections(face(end, s), near), end.point, (offset) => dot(offset, end.out) > -2 * HALF),
  )
  const normal = normalTo(other.out, side)
  // The straight face itself, or the chord of a curved one across this wall's width.
  if (p && q && distance(p, q) > TOLERANCE) {
    const inside = { x: end.point.x + normal.x * 2 * HALF, z: end.point.z + normal.z * 2 * HALF }
    const far = Math.max(distance(p, end.point), distance(q, end.point))
    join.zone = Math.max(join.zone, Math.min(far, end.length) + HALF)
    const face = planeThrough(p, q, inside)
    // The face goes no further than its wall does.
    return other.beyondFree && other.length < far + HALF ? [[face], [other.beyondFree]] : [[face]]
  }
  join.zone = Math.max(join.zone, 2 * HALF)
  return [[beyond(normal, end.point, HALF)]]
}

/**
 * Three or more walls: the two closest to straight on run through, mitred to
 * each other, and the rest butt against them, and against any other on the same
 * side that already stands closer to square.
 */
function crowd(ends: End[]): [End, Join][] {
  const pairs = ends.flatMap((p, i) => ends.slice(i + 1).map((q): [End, End] => [p, q]))
  // Where two pairs are equally straight, the less curved one runs through.
  const bent = ([p, q]: [End, End]) => Math.abs(p.curvature) + Math.abs(q.curvature)
  const opening = ([p, q]: [End, End]) => dot(p.out, q.out)
  const through = pairs.reduce((best, pair) => {
    const difference = opening(pair) - opening(best)
    return difference < -1e-9 || (difference <= 1e-9 && bent(pair) < bent(best)) ? pair : best
  })
  const [first, second] = through
  const joins: [End, Join][] = [
    [first, mitre(first, second)],
    [second, mitre(second, first)],
  ]

  const rest = ends
    .filter((end) => end !== first && end !== second)
    .sort((p, q) => Math.abs(dot(p.out, first.out)) - Math.abs(dot(q.out, first.out)))
  const placed: End[] = []
  for (const end of rest) {
    const join = flush()
    const side = sideOf(first, end)
    const stopAt = (other: End) => keep(join, buttAgainst(join, end, other))
    // Each through wall's face only counts on its own side of their mitre line.
    const split = unit(minus(first.out, second.out))
    const sides: [End, HalfPlane][] = [
      [first, beyond(split, end.point, 0)],
      [second, beyond({ x: -split.x, z: -split.z }, end.point, 0)],
    ]
    keep(
      join,
      sides.flatMap(([other, own]) => buttAgainst(join, end, other).map((region) => [own, ...region])),
    )
    for (const other of placed) {
      if (sideOf(first, other) === side) stopAt(other)
    }
    placed.push(end)
    joins.push([end, join])
  }
  return joins
}

/** How both ends of every wall are cut. */
export function wallJoins(walls: readonly Wall[]): Map<Id, [WallEnd, WallEnd]> {
  const result = new Map<Id, [WallEnd, WallEnd]>(wallEnds(walls))
  const junctions = junctionsOf(walls)
  const free = new Set(junctions.filter((m) => m.length === 1).map(([m]) => `${m.wall.id}:${m.end}`))
  for (const meeting of junctions) {
    // Axis-aligned junctions keep v1's square ends, except a plain corner of two:
    // there a square end would show its unpainted end face down the outside corner.
    const axisCorner = meeting.length === 2 && alongX(meeting[0].wall) !== alongX(meeting[1].wall)
    if (meeting.length < 2 || (meeting.every((m) => isSquare(m.wall)) && !axisCorner)) continue
    // By id, so a tie is settled the same way every time.
    const ends = meeting
      .map((m) => endOf(m, free.has(`${m.wall.id}:${1 - m.end}`)))
      .sort((p, q) => (p.wall.id < q.wall.id ? -1 : 1))
    const joins: [End, Join][] =
      ends.length === 2
        ? [
            [ends[0], mitre(ends[0], ends[1])],
            [ends[1], mitre(ends[1], ends[0])],
          ]
        : crowd(ends)
    for (const [{ wall, end }, join] of joins) {
      const pair: [WallEnd, WallEnd] = [...result.get(wall.id)!]
      pair[end] = join.reach === 0 && join.planes.length === 0 && join.unions.length === 0 ? 0 : join
      result.set(wall.id, pair)
    }
  }
  return result
}

/** A stretch of a wall's height whose two ends are cut one way; heights from the wall's own floor. */
export interface Band {
  bottom: number
  top: number
  ends: [WallEnd, WallEnd]
}

const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/**
 * How every wall's ends are cut at every height. Walls join where they share a point *and* a
 * height, so a tall wall joins the walls of each level it rises through. Walls of levels above
 * the active one are not drawn: they get no bands and cut nothing.
 */
export function wallBands(doc: HouseDoc, activeId: Id): Map<Id, Band[]> {
  const shownUpTo = Math.max(0, levelIndex(doc, activeId))
  const standing = Object.values(doc.walls)
    .filter((wall) => levelIndex(doc, wall.levelId) <= shownUpTo)
    .map((wall) => {
      const from = levelBase(doc, wall.levelId)
      return { wall, from, to: tidy(from + wallTop(doc, wall)) }
    })
  const heights = [...new Set(standing.flatMap(({ from, to }) => [from, to]))].sort((p, q) => p - q)
  const bands = new Map<Id, Band[]>(standing.map(({ wall }) => [wall.id, []]))
  heights.slice(1).forEach((high, i) => {
    const low = heights[i]
    const here = standing.filter(({ from, to }) => from <= low && to >= high)
    // A band between two levels' walls is the slab's thickness (v6). A wall rising through it is cut as it
    // is just above, with the walls that start there, so it has no seam under the slab.
    const inSlab = doc.levels.some(
      ({ id }) => Math.abs(levelBase(doc, id) - high) < 1e-9 && Math.abs(high - SLAB_THICKNESS - low) < 1e-9,
    )
    const starting = inSlab ? standing.filter((w) => Math.abs(w.from - high) < 1e-9 && !here.includes(w)) : []
    const ends = wallJoins(asOneLevel([...here, ...starting].map(({ wall }) => wall)))
    for (const { wall, from } of here) {
      const own = bands.get(wall.id)!
      const band: Band = { bottom: tidy(low - from), top: tidy(high - from), ends: ends.get(wall.id)! }
      const last = own.at(-1)
      // Cut alike above and below: one piece, with no seam.
      if (last && JSON.stringify(last.ends) === JSON.stringify(band.ends)) last.top = band.top
      else own.push(band)
    }
  })
  return bands
}
