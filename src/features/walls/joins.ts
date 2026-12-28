// How wall ends are cut where walls meet at any angle, straight or curved.
// Everything here is on the x/z plane, seen from above.
import { SLAB_THICKNESS, WALL_THICKNESS } from '../../core/constants'
import { wallReach, wallSides, wallThickness } from '../../core/wallFaces'
import { distance } from '../../core/geometry'
import { bottomOf, levelBase, levelIndex, wallTop } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { isPublishedList, restOf } from '../../core/untouched'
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

/** a mitred corner of today's walls reaches at most this far past its junction, then is cut flat */
export const MITRE_LIMIT = 2 * WALL_THICKNESS
/** v12: the limit for a wall of any thickness: twice its own thickness */
const mitreLimit = (wall: Wall) => 2 * wallThickness(wall)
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

/**
 * How far the face on `side` of `end` (the sign used by normalTo with end.out) lies from the line. Leaving
 * from a, the left of a→b is side -1; leaving from b, the wall is walked backwards, so it is side +1.
 */
function halfOn(end: End, side: number): number {
  const sides = wallSides(end.wall)
  return (end.end === 0 ? side < 0 : side > 0) ? sides.left : sides.right
}

function face(end: End, side: number): Face {
  const normal = normalTo(end.out, side)
  const half = halfOn(end, side)
  const point = { x: end.point.x + normal.x * half, z: end.point.z + normal.z * half }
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
  const halves = [halfOn(end, -side), halfOn(end, side), halfOn(other, side), halfOn(other, -side)]
  const even = halves.every((h) => h === halves[0])
  const outerHalf = halves[0]
  const limit = mitreLimit(end.wall)
  const bisector = unit(minus(out, other.out))
  // v12: walls of different thickness, or off their lines, meet along the line through their outer corner
  // and their inner one, as straight walls at the junction would; even walls keep the bisector, as before.
  const corners = even || !cornered ? [] : [outerCorner(end, other, side), innerCorner(end, other, side)]
  const square = corners.length > 0 && squareBend(end, other)
  const [outer, innerAtJunction] = square ? [null, null] : corners
  const tip = !cornered ? 0 : outer ? Math.max(0, -dot(minus(outer, point), out)) : outerHalf / Math.tan(turn / 2)
  join.reach = Math.min(tip, limit)
  if (cornered) join.past.push(outer && innerAtJunction ? planeThrough(innerAtJunction, outer, inFront(end, innerAtJunction, outer)) : beyond(bisector, point, 0))
  if (tip > limit) {
    // Flat across the corner, where each outer face is at the limit.
    const outwards = unit({ x: -out.x - other.out.x, z: -out.z - other.out.z })
    const edge = normalTo(out, -side)
    const corner = { x: -out.x * limit + edge.x * outerHalf, z: -out.z * limit + edge.z * outerHalf }
    join.past.push(beyond({ x: -outwards.x, z: -outwards.z }, point, -dot(outwards, corner)))
  }

  const inwards = { x: out.x + other.out.x, z: out.z + other.out.z }
  const meets = intersections(face(end, side), face(other, -side))
  const inner = square ? undefined : nearestAhead(meets, point, (offset) => dot(offset, inwards) > 0)
  const reach = wallReach(end.wall)
  if (inner && distance(inner, point) > TOLERANCE && distance(inner, point) <= Math.min(end.length, other.length) + reach) {
    // The wall keeps its own side of that line, away from its neighbour.
    const from = innerAtJunction && outer ? outer : point
    join.planes.push(innerAtJunction && outer ? planeThrough(outer, inner, inFront(end, inner, outer)) : beyond(normalTo(unit(minus(inner, point)), -side), point, 0))
    join.zone = Math.max(distance(inner, point), distance(from, point)) + reach
  } else if (cornered) {
    join.planes.push(innerAtJunction && outer ? planeThrough(innerAtJunction, outer, inFront(end, innerAtJunction, outer)) : beyond(bisector, point, 0))
    join.zone = Math.min(Math.max(tip, outer ? distance(outer, point) : 0), end.length) + reach
  }
  return join
}

/**
 * v51: whether two walls going all but straight on end square at their junction, as two in one line do: where their faces
 * cross far along the walls, or past them, the line between those corners would cut one of them lengthwise. Worked out
 * the same way round for both, or a corner right on the limit could be square for one and mitred for the other.
 */
function squareBend(end: End, other: End): boolean {
  const [p, q] = end.wall.id < other.wall.id || (end.wall.id === other.wall.id && end.end === 0) ? [end, other] : [other, end]
  if (dot(p.out, q.out) >= 0) return false
  const side = sideOf(p, q)
  const limit = Math.max(mitreLimit(p.wall), mitreLimit(q.wall))
  return [outerCorner(p, q, side), innerCorner(p, q, side)].some((corner) => corner && distance(corner, p.point) > limit)
}

/**
 * A point in the middle of the wall's own body, along it past both corners of its mitre: nearer the junction it can lie
 * on a much thicker neighbour's side of the line between them.
 */
function inFront(end: End, ...corners: Vec2[]): Vec2 {
  const { left, right } = wallSides(end.wall)
  // The body's middle line, a little along the wall.
  const middle = (left - right) / 2
  const normal = normalTo(end.out, end.end === 0 ? -1 : 1)
  const step = Math.max(0, ...corners.map((corner) => dot(minus(corner, end.point), end.out))) + Math.min(end.length / 2, wallThickness(end.wall))
  return { x: end.point.x + end.out.x * step + normal.x * middle, z: end.point.z + end.out.z * step + normal.z * middle }
}

/** Where two faces' tangent lines at the junction cross; null when parallel. */
function tangentsMeet(end: End, endSide: number, other: End, otherSide: number): Vec2 | null {
  const at = (e: End, s: number) => {
    const n = normalTo(e.out, s)
    const h = halfOn(e, s)
    return { point: { x: e.point.x + n.x * h, z: e.point.z + n.z * h }, dir: e.out }
  }
  const [p, q] = [at(end, endSide), at(other, otherSide)]
  const denominator = cross(p.dir, q.dir)
  if (Math.abs(denominator) < SAME_HEADING) return null
  const t = cross(minus(q.point, p.point), q.dir) / denominator
  return { x: p.point.x + p.dir.x * t, z: p.point.z + p.dir.z * t }
}

/** The outside corner of a mitre: where the two outer faces cross. */
const outerCorner = (end: End, other: End, side: number) => tangentsMeet(end, -side, other, side)
/** The inside corner of a mitre, at the junction's tangents. */
const innerCorner = (end: End, other: End, side: number) => tangentsMeet(end, side, other, -side)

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
    nearestAhead(intersections(face(end, s), near), end.point, (offset) => dot(offset, end.out) > -2 * wallReach(end.wall)),
  )
  const normal = normalTo(other.out, side)
  // The straight face itself, or the chord of a curved one across this wall's width.
  if (p && q && distance(p, q) > TOLERANCE) {
    const faceAt = halfOn(other, side)
    const inside = { x: end.point.x + normal.x * 2 * faceAt + normal.x * 1e-3, z: end.point.z + normal.z * 2 * faceAt + normal.z * 1e-3 }
    const far = Math.max(distance(p, end.point), distance(q, end.point))
    const reach = wallReach(end.wall)
    join.zone = Math.max(join.zone, Math.min(far, end.length) + reach)
    const face = planeThrough(p, q, inside)
    // The face goes no further than its wall does.
    return other.beyondFree && other.length < far + wallReach(other.wall) ? [[face], [other.beyondFree]] : [[face]]
  }
  join.zone = Math.max(join.zone, 2 * Math.max(wallReach(end.wall), halfOn(other, side)))
  return [[beyond(normal, end.point, halfOn(other, side))]]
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

/** A stretch of a wall's height whose two ends are cut one way; heights from the wall's own bottom (v13: on a platform, its top). */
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
  const { standing, stretches } = heightStretches(doc, activeId)
  const bands = new Map<Id, Band[]>(standing.map(({ wall }) => [wall.id, []]))
  for (const { low, high, here, ends, met } of stretches) {
    const freeReach = (wall: Wall, pair: [WallEnd, WallEnd]): [WallEnd, WallEnd] =>
      pair.map((cut, end) => (cut === 0 && !met.has(`${wall.id}:${end}`) ? wallThickness(wall) / 2 : cut)) as [WallEnd, WallEnd]
    for (const { wall, from } of here) {
      const own = bands.get(wall.id)!
      const band: Band = { bottom: tidy(low - from), top: tidy(high - from), ends: freeReach(wall, ends.get(wall.id)!) }
      const last = own.at(-1)
      // Cut alike above and below: one piece, with no seam.
      if (last && JSON.stringify(last.ends) === JSON.stringify(band.ends)) last.top = band.top
      else own.push(band)
    }
  }
  return bands
}

/** Per doc (every commit makes a new one; v55: per its walls and levels, restOf): which ends of every wall are free at its top, every level shown. */
const freeTops = new WeakMap<object, Map<Id, [boolean, boolean]>>()

/**
 * v42 (SPEC v42 rules F6, F2b): per wall, whether each end is free at the wall's top, its highest band, as wallBands
 * cuts it there (it meets no other wall standing at that height, and so reaches half its thickness past its point).
 * What stands on a wall meets its top, so this is the end the parts on it must cover. Every level is taken as shown.
 */
export function freeAtTop(doc: HouseDoc): Map<Id, [boolean, boolean]> {
  const rest = restOf(doc)
  let found = freeTops.get(rest)
  if (found) return found
  found = new Map()
  const top = doc.levels.at(-1)
  if (top) {
    for (const { high, here, ends, met } of heightStretches(doc, top.id).stretches) {
      for (const { wall, to } of here) {
        if (Math.abs(to - high) > 1e-9) continue
        const cuts = ends.get(wall.id)!
        found.set(wall.id, [cuts[0] === 0 && !met.has(`${wall.id}:0`), cuts[1] === 0 && !met.has(`${wall.id}:1`)])
      }
    }
  }
  freeTops.set(rest, found)
  return found
}

/** The walls standing up to the active level, and per height stretch between their bottoms and tops, who stands there, how they join, and which ends meet another wall. */
function heightStretches(doc: HouseDoc, activeId: Id): Stretches {
  const shownUpTo = Math.max(0, levelIndex(doc, activeId))
  if (!isPublishedList(doc.walls) || !isPublishedList(doc.levels)) return workOutStretches(doc, shownUpTo)
  let known = stretchesOf.get(doc.walls)
  if (known?.levels !== doc.levels) stretchesOf.set(doc.walls, (known = { levels: doc.levels, upTo: new Map() }))
  let found = known.upTo.get(shownUpTo)
  if (!found) known.upTo.set(shownUpTo, (found = workOutStretches(doc, shownUpTo)))
  return found
}

type Stretches = ReturnType<typeof workOutStretches>

/** v56: by the walls and storeys of a published house, all that is read: the walls drawn, the slabs and the free ends ask for the same. Read only. */
const stretchesOf = new WeakMap<HouseDoc['walls'], { levels: HouseDoc['levels']; upTo: Map<number, Stretches> }>()

function workOutStretches(doc: HouseDoc, shownUpTo: number) {
  const standing = Object.values(doc.walls)
    .filter((wall) => levelIndex(doc, wall.levelId) <= shownUpTo)
    .map((wall) => {
      // v13: a wall standing on a platform starts there; its top stays where it was (SPEC v13 rule 11).
      const floor = levelBase(doc, wall.levelId)
      return { wall, from: tidy(floor + bottomOf(wall)), to: tidy(floor + wallTop(doc, wall)) }
    })
  const heights = [...new Set(standing.flatMap(({ from, to }) => [from, to]))].sort((p, q) => p - q)
  const stretches = heights.slice(1).map((high, i) => {
    const low = heights[i]
    const here = standing.filter(({ from, to }) => from <= low && to >= high)
    // A band between two levels' walls is the slab's thickness (v6). A wall rising through it is cut as it
    // is just above, with the walls that start there, so it has no seam under the slab.
    const inSlab = doc.levels.some(
      ({ id }) => Math.abs(levelBase(doc, id) - high) < 1e-9 && Math.abs(high - SLAB_THICKNESS - low) < 1e-9,
    )
    const starting = inSlab ? standing.filter((w) => Math.abs(w.from - high) < 1e-9 && !here.includes(w)) : []
    const walls = asOneLevel([...here, ...starting].map(({ wall }) => wall))
    // v42 (SPEC v42 rule F6): an end that meets no other wall at this height is free; it reaches half the wall's
    // thickness past its point, as a corner does, so a wall from grid point to grid point covers both. Above a low
    // wall's top a tall wall is then whole as a lone wall is (rule 9).
    const met = new Set(junctionsOf(walls).filter((members) => members.length > 1).flatMap((members) => members.map(({ wall, end }) => `${wall.id}:${end}`)))
    return { low, high, here, ends: wallJoins(walls), met }
  })
  return { standing, stretches }
}
