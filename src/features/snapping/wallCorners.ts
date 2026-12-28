// v56 (SPEC v56 rule 7): where the walls of a level meet, seen from above as they are drawn: how far each face runs, and
// the corners the faces make. Pure; worked out once per house.
import type { HouseDoc, Id, Side, Vec2 } from '../../core/types'
import { wallsOnLevel } from '../../core/levels'
import { restOf } from '../../core/untouched'
import { straightFaces, wallThickness } from '../../core/wallFaces'
import { wallPrisms, type Prism } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { asOneLevel, junctionsOf } from '../walls/wallShape'

/** A corner of two or more walls' faces, and the faces that end there. */
export interface FaceCorner {
  at: Vec2
  faces: { wall: Id; side: Side }[]
}

export interface WallCorners {
  /** each straight wall's faces, left then right, as far as they are drawn; to its own end where no wall joins it */
  faces: ReadonlyMap<Id, readonly [Vec2, Vec2][]>
  corners: readonly FaceCorner[]
  /** each wall's ends (at a, at b) another wall joins, with how far round the point the corner's own faces cross; null at a free end and where no corner is made */
  joints: ReadonlyMap<Id, readonly [number | null, number | null]>
}

const SAME = 1e-4
/** a curved wall is drawn in chords, which stop up to this short of the corner its curve would make: one corner all the same */
const ONE_CORNER = 0.003
/** another wall's body is looked for this far off a face, metres: one standing against the face hides it as well */
const OFF = 2e-4

const apart = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z)
const between = (p: Vec2, q: Vec2, t: number): Vec2 => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })

/** A piece of a wall, and the box round it. */
interface Body {
  corners: Prism['corners']
  low: Vec2
  high: Vec2
}

const boxed = ({ corners }: Pick<Prism, 'corners'>): Body => {
  const [xs, zs] = [corners.map((p) => p.x), corners.map((p) => p.z)]
  return { corners, low: { x: Math.min(...xs) - OFF, z: Math.min(...zs) - OFF }, high: { x: Math.max(...xs) + OFF, z: Math.max(...zs) + OFF } }
}

/** The boxes round a body and round the line p–q have something in common. */
const reaches = ({ low, high }: Body, p: Vec2, q: Vec2): boolean =>
  Math.min(p.x, q.x) <= high.x && Math.max(p.x, q.x) >= low.x && Math.min(p.z, q.z) <= high.z && Math.max(p.z, q.z) >= low.z

/** A stretch of a wall's outline that shows: one of its sides, or an end of it. */
interface Stretch {
  wall: Id
  side: Side | null
  from: Vec2
  to: Vec2
  /** of a piece no other wall comes near, nor what one cuts: it makes no corner by itself */
  alone?: true
}

/**
 * The parts of the line p–q (0 to 1 along it) no body stands on or against, `out` being the way it looks. Whether one does is seen a
 * hair off the line; where it begins is where its own edge crosses the line itself, so that a sharp corner stays where it is drawn.
 */
function showing(p: Vec2, q: Vec2, out: Vec2, bodies: readonly Body[]): [number, number][] {
  const covered: [number, number][] = []
  const [dx, dz] = [q.x - p.x, q.z - p.z]
  for (const { corners } of bodies) {
    let [low, high, from, to] = [0, 1, 0, 1]
    for (let i = 0; i < corners.length && low < high; i++) {
      const [a, b] = [corners[i], corners[(i + 1) % corners.length]]
      const [ex, ez] = [b.x - a.x, b.z - a.z]
      const length = Math.hypot(ex, ez)
      if (length < 1e-9) continue
      // How far inside this edge, a prism's corners running with a positive signedArea: on the line, and that hair off it.
      const inside = (ex * (p.z - a.z) - ez * (p.x - a.x)) / length
      const hair = ((ex * out.z - ez * out.x) / length) * OFF
      const gain = (ex * dz - ez * dx) / length
      if (Math.abs(gain) < 1e-9) {
        if (inside + hair < 0) high = -1
        continue
      }
      const [seen, exact] = [-(inside + hair) / gain, -inside / gain]
      if (gain > 0) {
        if (seen > low) [low, from] = [seen, exact]
      } else if (seen < high) [high, to] = [seen, exact]
    }
    if (low < high && from < to) covered.push([from, to])
  }
  covered.sort((one, other) => one[0] - other[0])
  const shown: [number, number][] = []
  let at = 0
  for (const [from, to] of covered) {
    if (from > at) shown.push([at, Math.min(1, from)])
    at = Math.max(at, to)
  }
  if (at < 1) shown.push([at, 1])
  return shown.filter(([from, to]) => (to - from) * Math.hypot(dx, dz) > SAME)
}

/** What shows of the outlines of these walls, their bodies put together. */
function outlineOf(walls: readonly { id: Id; body: readonly Body[] }[]): Stretch[] {
  const bodies = walls.flatMap(({ body }) => body)
  return walls.flatMap(({ id, body }) => {
    const cut = body.filter(({ corners }) => corners.some((p) => p.face === 'end'))
    const others = [...cut, ...walls.flatMap((other) => (other.id === id ? [] : other.body))]
    return body.flatMap((prism) => {
      // A curve is many chords, most of them far from the other walls and from what those cut: its sides all show, and only its seams are looked at.
      const alone = body.length > 4 && !others.some((other) => reaches(other, prism.low, prism.high))
      return prism.corners.flatMap((p, i): Stretch[] => {
        const q = prism.corners[(i + 1) % prism.corners.length]
        const length = apart(p, q)
        if (length <= SAME) return []
        const out = { x: (q.z - p.z) / length, z: -(q.x - p.x) / length }
        const side = p.face === 'left' || p.face === 'right' ? p.face : null
        if (alone && side) return [{ wall: id, side, from: p, to: q, alone }]
        return showing(p, q, out, bodies.filter((other) => other !== prism && reaches(other, p, q))).map(([from, to]) => ({ wall: id, side, from: between(p, q, from), to: between(p, q, to) }))
      })
    })
  })
}

/** A way the outline goes on from a point of it. */
interface Way {
  stretch: Stretch
  x: number
  z: number
}

/** The ways these stretches go on from a point: one from a stretch's end, two where it runs on through. */
function waysFrom(at: Vec2, outline: readonly Stretch[]): Way[] {
  return outline.flatMap((stretch) => {
    const { from, to } = stretch
    const length = apart(from, to)
    const [x, z] = [(to.x - from.x) / length, (to.z - from.z) / length]
    const along = (at.x - from.x) * x + (at.z - from.z) * z
    // Asked of every stretch for every end of one: the commonest no first.
    if (Math.abs((at.x - from.x) * z - (at.z - from.z) * x) > ONE_CORNER || along < -ONE_CORNER || along > length + ONE_CORNER) return []
    return [...(along < length - ONE_CORNER ? [{ stretch, x, z }] : []), ...(along > ONE_CORNER ? [{ stretch, x: -x, z: -z }] : [])]
  })
}

/** as good as in one line: the cosine of a degree and a bit */
const IN_LINE = 0.9998
/** a slit between two walls' cuts that nearly meet, narrower than three degrees: nobody sees it, and its foot is no corner */
const SLIT = 0.9986

/** The outline turns at a point these are the ways from: not where it runs straight on, nor from chord to chord of one curved face. */
function turns(ways: readonly Way[]): boolean {
  const [first] = ways
  if (ways.length === 2 && first.stretch.side && first.stretch.side === ways[1].stretch.side && first.stretch.wall === ways[1].stretch.wall) return false
  const cosine = ways.map((way) => way.x * first.x + way.z * first.z)
  return cosine.some((by) => by < SLIT) && cosine.some((by) => Math.abs(by) < IN_LINE)
}

function workOut(doc: HouseDoc, levelId: Id): WallCorners {
  const walls = asOneLevel(wallsOnLevel(doc, levelId))
  const joins = wallJoins(walls)
  const faces = new Map<Id, [Vec2, Vec2][]>(walls.flatMap((wall) => {
    const own = straightFaces(wall)
    return own ? [[wall.id, own.map(([a, b]): [Vec2, Vec2] => [a, b])]] : []
  }))
  const joints = new Map<Id, [number | null, number | null]>(walls.map((wall) => [wall.id, [null, null]]))
  const bodies = new Map(walls.map((wall) => [wall.id, wallPrisms(wall, [], 1, joins.get(wall.id)!).map(boxed)]))
  const corners: FaceCorner[] = []
  for (const meeting of junctionsOf(walls)) {
    if (meeting.length < 2) continue
    const node = meeting[0].end === 0 ? meeting[0].wall.a : meeting[0].wall.b
    const members = [...new Set(meeting.map(({ wall }) => wall))]
    const outline = outlineOf(members.map((wall) => ({ id: wall.id, body: bodies.get(wall.id)! })))
    // Two walls may meet at both their ends: each corner is one of the end it is nearer to.
    const farOf = new Map(meeting.map(({ wall, end }) => [wall.id, end === 0 ? wall.b : wall.a]))
    const isHere = (at: Vec2, ids: readonly Id[]) => ids.every((id) => apart(at, node) <= apart(at, farOf.get(id)!))
    const made: Vec2[] = []
    // The straight walls' first: where a curve's chord stops beside a straight face's end, that end is the corner.
    const near = outline.filter(({ alone }) => !alone)
    for (const stretch of [...near.filter(({ wall }) => faces.has(wall)), ...near.filter(({ wall }) => !faces.has(wall))]) {
      for (const at of [stretch.from, stretch.to]) {
        if (!isHere(at, [stretch.wall]) || made.some((corner) => apart(corner, at) <= ONE_CORNER)) continue
        const ways = waysFrom(at, outline)
        const ids = [...new Set(ways.map((way) => way.stretch.wall))]
        if (!turns(ways) || !isHere(at, ids)) continue
        made.push(at)
        const sides = ways.flatMap(({ stretch: { wall, side } }) => (side ? [{ wall, side }] : []))
        corners.push({ at, faces: sides.filter((one, i) => sides.findIndex((other) => other.wall === one.wall && other.side === one.side) === i) })
      }
    }
    // A straight wall's face runs to where another wall stands on it or against it.
    for (const { wall, end } of meeting)
      (faces.get(wall.id) ?? []).forEach((face, i) => {
        const [x, z] = [face[1].x - face[0].x, face[1].z - face[0].z]
        const along = (p: Vec2) => ((p.x - face[0].x) * x + (p.z - face[0].z) * z) / (x * x + z * z)
        const side = i === 0 ? 'left' : 'right'
        const shown = outline.filter((one) => one.wall === wall.id && one.side === side)
        // From the wall's other end on, as far as nothing covers it.
        const runs = shown.map(({ from, to }) => ((along(from) < along(to)) === (end === 1) ? [from, to] : [to, from]))
        runs.sort((one, other) => (along(one[0]) - along(other[0])) * (end === 1 ? 1 : -1))
        const stop = runs.findIndex(([near], k) => k > 0 && apart(runs[k - 1][1], near) > SAME)
        const last = runs.at(stop < 0 ? -1 : stop - 1)
        if (last) face[end] = last[1]
      })
    const reach = Math.max(0, ...made.map((corner) => apart(corner, node))) + Math.max(...members.map(wallThickness))
    for (const { wall, end } of meeting) joints.get(wall.id)![end] = made.length ? reach : null
  }
  return { faces, corners, joints }
}

/** Per house (v55: but for its stairs and railings, which are not read), each level's corners: asked on every pointer move. */
const known = new WeakMap<object, Map<Id, WallCorners>>()

/** The corners the walls of this level make, those rising into it from below among them. */
export function wallCorners(doc: HouseDoc, levelId: Id): WallCorners {
  const rest = restOf(doc)
  let levels = known.get(rest)
  if (!levels) known.set(rest, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) levels.set(levelId, (found = workOut(doc, levelId)))
  return found
}
