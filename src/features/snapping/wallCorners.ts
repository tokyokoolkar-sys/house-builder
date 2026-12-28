// v56 (SPEC v56 rule 7): where the walls of a level meet, seen from above as they are drawn: how far each face runs, and
// the corners the faces make. Pure; worked out once per house.
import type { HouseDoc, Id, Side, Vec2, Wall } from '../../core/types'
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
  /** each wall's ends (at a, at b) another wall joins, with how far round the point the corner's own faces cross; null at a free end */
  joints: ReadonlyMap<Id, readonly [number | null, number | null]>
}

const SAME = 1e-4
/** a curved wall is drawn in chords, which stop up to this short of the corner its curve would make: one corner all the same */
const ONE_CORNER = 0.003
/** where another wall's body is looked for at a face's end, metres: this far off the face, and this far back along it, so that a sharp corner's other wall is not taken for one standing over it */
const OFF = 2e-4
const BACK = 2e-3

const apart = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z)

/** One face at one end of its wall. */
interface FaceEnd {
  wall: Id
  side: Side
  end: 0 | 1
  at: Vec2
  /** the way the face runs on past its end, and the way it looks */
  on: Vec2
  out: Vec2
}

/** The point is in a piece of a wall, or on its edge. */
const inPrism = (p: Vec2, { corners }: Prism): boolean =>
  corners.every((a, i) => {
    const b = corners[(i + 1) % corners.length]
    // A prism's corners run with a positive signedArea.
    return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) >= -1e-9
  })

/** Where one face of a wall is drawn to at both its ends; null for a wall with nothing of the face left. */
function faceEnds(wall: Wall, prisms: readonly Prism[], side: Side): [FaceEnd, FaceEnd] | null {
  let [first, last]: [{ s: number; at: Vec2; to: Vec2 } | null, { s: number; at: Vec2; to: Vec2 } | null] = [null, null]
  for (const { corners } of prisms)
    corners.forEach((p, i) => {
      if (p.face !== side) return
      const q = corners[(i + 1) % corners.length]
      const [sp, sq] = [p.s ?? 0, q.s ?? 0]
      if (apart(p, q) <= SAME) return
      const [low, high] = sp <= sq ? [p, q] : [q, p]
      if (!first || Math.min(sp, sq) < first.s) first = { s: Math.min(sp, sq), at: low, to: high }
      if (!last || Math.max(sp, sq) > last.s) last = { s: Math.max(sp, sq), at: high, to: low }
    })
  if (!first || !last) return null
  const endAt = ({ at, to }: { at: Vec2; to: Vec2 }, end: 0 | 1): FaceEnd => {
    const length = apart(at, to)
    const on = { x: (at.x - to.x) / length, z: (at.z - to.z) / length }
    // a→b is against `on` at a and along it at b; the left of a→b is (dz, -dx).
    const turn = (end === 1) === (side === 'left') ? 1 : -1
    return { wall: wall.id, side, end, at: { x: at.x, z: at.z }, on, out: { x: on.z * turn, z: -on.x * turn } }
  }
  return [endAt(first, 0), endAt(last, 1)]
}

function workOut(doc: HouseDoc, levelId: Id): WallCorners {
  const walls = asOneLevel(wallsOnLevel(doc, levelId))
  const joins = wallJoins(walls)
  const bodies = new Map(walls.map((wall) => [wall.id, wallPrisms(wall, [], 1, joins.get(wall.id)!)]))
  const drawn = new Map(walls.map((wall) => [wall.id, (['left', 'right'] as const).map((side) => faceEnds(wall, bodies.get(wall.id)!, side))]))
  const faces = new Map<Id, [Vec2, Vec2][]>(walls.flatMap((wall) => {
    const own = straightFaces(wall)
    return own ? [[wall.id, own.map(([a, b]): [Vec2, Vec2] => [a, b])]] : []
  }))
  const joints = new Map<Id, [number | null, number | null]>(walls.map((wall) => [wall.id, [null, null]]))
  const corners: FaceCorner[] = []
  for (const meeting of junctionsOf(walls)) {
    if (meeting.length < 2) continue
    const ends = meeting.flatMap(({ wall, end }) => drawn.get(wall.id)!.flatMap((pair) => (pair ? [pair[end]] : [])))
    // A face that runs on under a wall standing against it ends where that wall starts: the face end of its own that
    // lies on it, the farthest from the junction.
    const under = ({ wall, at, on, out }: FaceEnd) => {
      const beside = { x: at.x + out.x * OFF - on.x * BACK, z: at.z + out.z * OFF - on.z * BACK }
      return meeting.some((other) => other.wall.id !== wall && bodies.get(other.wall.id)!.some((prism) => inPrism(beside, prism)))
    }
    const seen = ends.filter((one) => !under(one))
    const stops = ends.map((one): FaceEnd | null => {
      if (seen.includes(one)) return one
      const back = (p: Vec2) => -((p.x - one.at.x) * one.on.x + (p.z - one.at.z) * one.on.z)
      const on = seen.filter(({ wall, at }) => wall !== one.wall && Math.abs((at.x - one.at.x) * one.out.x + (at.z - one.at.z) * one.out.z) <= SAME && back(at) > SAME)
      if (!on.length) return null
      return { ...one, at: on.reduce((far, next) => (back(next.at) > back(far.at) ? next : far)).at }
    })
    const here: (FaceCorner & { ends: FaceEnd[] })[] = []
    // The straight walls' first: where a curve's chord stops beside a straight face's end, that end is the corner.
    for (const one of [...stops.filter((s) => s && faces.has(s.wall)), ...stops.filter((s) => s && !faces.has(s.wall))]) {
      if (!one) continue
      const ring = faces.get(one.wall)?.[one.side === 'left' ? 0 : 1]
      if (ring) ring[one.end] = one.at
      const at = here.find((corner) => apart(corner.at, one.at) <= ONE_CORNER)
      if (at) at.ends.push(one)
      else here.push({ at: one.at, faces: [], ends: [one] })
    }
    // Two faces that carry on in one line make no corner.
    const made = here.filter(({ ends: [p, q, more] }) => !(p && q && !more && p.on.x * q.on.x + p.on.z * q.on.z < -1 + 1e-6))
    corners.push(...made.map((corner) => ({ at: corner.at, faces: corner.ends.map(({ wall, side }) => ({ wall, side })) })))
    const node = meeting[0].end === 0 ? meeting[0].wall.a : meeting[0].wall.b
    const reach = Math.max(0, ...made.map((corner) => apart(corner.at, node))) + Math.max(...meeting.map(({ wall }) => wallThickness(wall)))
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
