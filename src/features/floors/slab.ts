// An upper level's floor slab as plain numbers: its outline, the stair holes and voids cut out of
// it, and the closed solid that is left. Pure, tested.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { ShapeUtils, Vector2 } from 'three'
import { SLAB_THICKNESS, WALL_THICKNESS } from '../../core/constants'
import { cleaned, safeGrid } from '../../core/safeClip'
import { wallSides, wallThickness } from '../../core/wallFaces'
import { distance, isSimplePolygon, pointAlong, pointInPolygon, signedArea } from '../../core/geometry'
import { levelBase, levelIndex, stairRise, wallsOnLevel, wallTop } from '../../core/levels'
import { stairFootprint } from '../../core/stairs'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { roomFinishFor } from '../rooms/roomFinish'
import { reachesAbove } from '../stairs/landing'
import { polyline } from '../walls/arc'
import type { Room } from '../walls/rooms'
import { freeEndReach, type FreeEnd } from '../walls/freeEnds'
import { roomsFor } from '../walls/useRooms'
import { floorOutline } from './floorOutline'
import { besideStretches } from './besideWalls'
import { heldAt } from './besideWindows'
import type { OwnedHole } from './slabFaces'

/**
 * How far a slab's edge inside a wall rising through its level stops past that wall's inner face, into its body,
 * hidden there (and a drawn floor's edge along a wall, inside its face). v43 (SPEC v43 J3): every other slab edge
 * reaches its wall's face exactly; v42 stood those this far past it too, so that they never lay in the face of the wall
 * standing on the slab. That wall now leaves out what of it would lie there (its rest, the hair above the floor).
 */
export const SLAB_PROUD = 0.002

/** closer than this, two points are one */
const SAME = 1e-6
/** caps the mitre of a corner that all but doubles back */
const MITRE_FLOOR = 0.1

/** above this (a cosine, 45°), edges moved by different amounts meet in a square step, not a mitre */
const STEP_BELOW = Math.SQRT1_2
/** v43: a corner drawn at 45° reads as one wherever it lies (its cosine computed a hair over STEP_BELOW is still 45°) */
const AT_45 = 1e-9
/** v43: at a point (a corner sharper than 135°, below -STEP_BELOW) whose moved edges' lines meet farther off than this
 * many times the larger move, or never, `grow` asked to square points ends square there */
const MITRE_LIMIT = 8

/**
 * A ring with each edge moved out (away from the inside) by its own distance; a negative one moves
 * it in. Corners are where the moved edges meet, capped where an edge all but doubles back. Where
 * two edges at a shallow corner move by different amounts their lines meet far off (or never), so
 * the corner becomes a square step between the two instead; at a corner that all but doubles back (a point), a
 * square end.
 */
export function grow(ring: readonly Vec2[], push: (i: number) => number, squarePoints = false): Vec2[] {
  const way = Math.sign(signedArea(ring))
  const normals = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const length = distance(p, q)
    return { x: (way * (q.z - p.z)) / length, z: (-way * (q.x - p.x)) / length }
  })
  return ring.flatMap((p, i) => {
    const h = (i + ring.length - 1) % ring.length
    const [n1, n2] = [normals[h], normals[i]]
    const [d1, d2] = [push(h), push(i)]
    const c = n1.x * n2.x + n1.z * n2.z
    const differ = Math.abs(d1 - d2) >= SAME
    const square = [
      { x: p.x + n1.x * d1, z: p.z + n1.z * d1 },
      { x: p.x + n2.x * d2, z: p.z + n2.z * d2 },
    ]
    if (differ && c > STEP_BELOW + AT_45) return square
    // v43 (SPEC v43 rule W3): asked to (a floor reaching over the walls below), a point (a corner sharper than 135°) both
    // of whose edges move out squares off where their lines meet farther off than MITRE_LIMIT times the larger move, or
    // never, instead of leaving them slanting to it. Moved in, the lines of a point cross: it stays a point.
    const point = squarePoints && c < -STEP_BELOW && d1 >= 0 && d2 >= 0
    if (!differ || 1 - c * c < SAME) {
      const d = (d1 + d2) / 2
      if (point && (differ || (Math.abs(d) >= SAME && 1 + c < 2 / MITRE_LIMIT ** 2))) return square
      const scale = d / Math.max(MITRE_FLOOR, 1 + c)
      return { x: p.x + (n1.x + n2.x) * scale, z: p.z + (n1.z + n2.z) * scale }
    }
    // The point that lies d1 out along n1 and d2 out along n2 (here at least 45° apart).
    const k1 = (d1 - c * d2) / (1 - c * c)
    const k2 = (d2 - c * d1) / (1 - c * c)
    const meet = { x: p.x + k1 * n1.x + k2 * n2.x, z: p.z + k1 * n1.z + k2 * n2.z }
    return point && distance(meet, p) > MITRE_LIMIT * Math.max(Math.abs(d1), Math.abs(d2)) ? square : meet
  })
}

/** how far, and how far off parallel (as a sine), an edge may lie from a wall and still run along it */
const ALONG_REACH = 0.02
const ALONG_TURN = 0.05
/** stretches shorter than this are not worth a corner of their own */
const ALONG_MIN = 0.01

/** The walls as straight pieces: a curved wall by the chords it is drawn with (as the room outlines are). */
/** A wall's line, carried on past each of its free ends (`ends`) to that end's face, half its thickness (v42 F6). */
function wallLine(wall: Wall, ends: readonly FreeEnd[]): Vec2[] {
  const points = polyline(wall)
  if (!ends.length || points.length < 2) return points
  const reach = wallThickness(wall) / 2
  const past = (end: FreeEnd) => ({ x: end.at.x - end.into.x * reach, z: end.at.z - end.into.z * reach })
  const own = ends.filter((end) => end.wall.id === wall.id)
  const first = own.find((end) => end.at === wall.a)
  const last = own.find((end) => end.at === wall.b)
  return [...(first ? [past(first)] : []), ...points, ...(last ? [past(last)] : [])]
}

const chordsOf = (walls: readonly Wall[], ends: readonly FreeEnd[] = []): [Vec2, Vec2][] =>
  walls.flatMap((wall) => {
    const points = wallLine(wall, ends)
    return points.slice(1).map((q, i): [Vec2, Vec2] => [points[i], q])
  })

/**
 * v12: how far the face of a wall lying along edge p→q is from its line, on the side `direction` points to
 * (the farthest such face when several walls lie along it); `fallback` when none does.
 */
export function faceAlong(walls: readonly Wall[], p: Vec2, q: Vec2, direction: Vec2, fallback = WALL_THICKNESS / 2, ends: readonly FreeEnd[] = []): number {
  return faceBy(linesOf(walls, ends), p, q, direction, fallback)
}

/** A wall with its line (wallLine) and the box round it: worked out once where many edges ask about the same walls. */
interface Line {
  wall: Wall
  points: Vec2[]
  box: Box
}
const linesOf = (walls: readonly Wall[], ends: readonly FreeEnd[]): Line[] =>
  walls.map((wall) => {
    const points = wallLine(wall, ends)
    return { wall, points, box: boxOf(points) }
  })

/** faceAlong for walls whose lines are known. */
function faceBy(lines: readonly Line[], p: Vec2, q: Vec2, direction: Vec2, fallback: number): number {
  let face: number | null = null
  // An edge runs along a wall only within ALONG_REACH of it: a wall whose box lies farther off is passed over.
  const near: Box = [Math.min(p.x, q.x) - 2 * ALONG_REACH, Math.min(p.z, q.z) - 2 * ALONG_REACH, Math.max(p.x, q.x) + 2 * ALONG_REACH, Math.max(p.z, q.z) + 2 * ALONG_REACH]
  for (const { wall, points, box } of lines) {
    if (!boxesMeet(near, box)) continue
    const along = points.slice(1).some((b, i) => alongStretches(p, q, [[points[i], b]]).length > 0)
    if (!along) continue
    const [a, b] = [wall.a, wall.b]
    // The left normal of a→b, as in walls/arc.ts; a curved wall by its chord, which bows the same way. v39: right
    // for every point of an arc, as none is more than a half circle (voidCurves.test, an offset ring).
    const left = (b.z - a.z) * direction.x - (b.x - a.x) * direction.z > 0
    const sides = wallSides(wall)
    face = Math.max(face ?? 0, left ? sides.left : sides.right)
  }
  return face ?? fallback
}

/** Each edge's unit normal pointing out of the ring (edge i runs from ring[i] to the next). */
function outwardNormals(ring: readonly Vec2[]): Vec2[] {
  const way = Math.sign(signedArea(ring))
  return ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const length = distance(p, q) || 1
    return { x: (way * (q.z - p.z)) / length, z: (-way * (q.x - p.x)) / length }
  })
}

/** The stretches of the edge p→q, in metres from p, that run along one of these chords, merged and in order. */
function alongStretches(p: Vec2, q: Vec2, chords: readonly [Vec2, Vec2][]): [number, number][] {
  const length = distance(p, q)
  if (length <= SAME) return []
  const u = { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
  const across = (r: Vec2) => Math.abs((r.x - p.x) * u.z - (r.z - p.z) * u.x)
  const share = (r: Vec2) => (r.x - p.x) * u.x + (r.z - p.z) * u.z
  const found = chords.flatMap(([a, b]): [number, number][] => {
    const long = distance(a, b)
    if (long <= SAME) return []
    if (Math.abs(u.x * (b.z - a.z) - u.z * (b.x - a.x)) / long > ALONG_TURN) return []
    if (across(a) > ALONG_REACH || across(b) > ALONG_REACH) return []
    const from = Math.max(0, Math.min(share(a), share(b)))
    const to = Math.min(length, Math.max(share(a), share(b)))
    return to - from > ALONG_MIN ? [[from, to]] : []
  })
  found.sort((x, y) => x[0] - y[0])
  const merged: [number, number][] = []
  for (const [from, to] of found) {
    const last = merged.at(-1)
    if (last && from <= last[1] + ALONG_MIN) last[1] = Math.max(last[1], to)
    else merged.push([from, to])
  }
  return merged
}

/** The ring with each edge cut where these walls start or stop running along it, and which pieces run along one. */
function splitAlong(ring: readonly Vec2[], walls: readonly Wall[], ends: readonly FreeEnd[] = []): { ring: Vec2[]; along: boolean[] } {
  const chords = chordsOf(walls, ends)
  const out: Vec2[] = []
  const along: boolean[] = []
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const length = distance(p, q)
    const cuts = [0]
    const flags: boolean[] = []
    for (const [from, to] of alongStretches(p, q, chords)) {
      if (from > cuts.at(-1)! + ALONG_MIN) {
        flags.push(false)
        cuts.push(from)
      } else cuts[cuts.length - 1] = cuts.length === 1 ? 0 : from
      flags.push(true)
      cuts.push(to)
    }
    if (cuts.at(-1)! < length - ALONG_MIN) {
      flags.push(false)
      cuts.push(length)
    } else cuts[cuts.length - 1] = length
    flags.forEach((flag, k) => {
      out.push(k === 0 ? p : pointAlong(p, q, cuts[k]))
      along.push(flag)
    })
  })
  return { ring: out, along }
}

/** True when p lies on segment a–b (within SAME_LINE). */
function onSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  const length = distance(a, b)
  if (length <= SAME) return distance(p, a) <= SAME_LINE
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const t = (p.x - a.x) * u.x + (p.z - a.z) * u.z
  return Math.abs((p.x - a.x) * u.z - (p.z - a.z) * u.x) <= SAME_LINE && t >= -SAME_LINE && t <= length + SAME_LINE
}
const SAME_LINE = 1e-4

/** Without its repeated points: an edge without length has no direction to push. */
const tidyRing = (polygon: readonly Vec2[]) => polygon.filter((p, i) => distance(p, polygon[(i + 1) % polygon.length]) > SAME)

/**
 * A room pushed out to the outer face of the walls around it, mitred at its corners. Along a tall
 * wall rising through the level (`tall`) it stops a hair inside that wall's inner face instead, so
 * the tall wall stands whole, its windows uncut; an edge only partly along one steps where it ends.
 * A glass room's slab (`glass`) stands SLAB_PROUD past the walls' faces instead, as every slab did in v42 (SPEC v43 J3
 * f): its walls keep their rest inside it, glass joining only glass, and the rest's face must not lie in the glass's side.
 */
export function slabOutline(polygon: readonly Vec2[], tall: readonly Wall[] = [], walls: readonly Wall[] = [], glass = false): Vec2[] {
  const { ring, along } = splitAlong(tidyRing(polygon), tall)
  const normals = outwardNormals(ring)
  const edge = (i: number) => [ring[i], ring[(i + 1) % ring.length]] as const
  // v12: each edge to the face of its own wall (`walls`, the room's), which may be thicker or off its line.
  return grow(ring, (i) => {
    const n = normals[i]
    if (along[i]) return SLAB_PROUD - faceAlong(tall, ...edge(i), { x: -n.x, z: -n.z })
    const face = faceAlong(walls, ...edge(i), n)
    return face > 1e-9 && glass ? face + SLAB_PROUD : face
  })
}

/**
 * v42 (SPEC v42 rule F2): the outline carried out to the face of each of these walls it runs along, away from the
 * outline (v43 J3: to the face exactly; v42 SLAB_PROUD past it). v43 (SPEC v43 rules W1-W3): an edge that runs along a wall for any part of its length
 * moves out whole, and every edge joined to it without a real corner moves out as far (evenRuns), so no step is left
 * where a wall stops or curves away. The outline itself when no edge runs along one.
 */
export function grownAlong(
  polygon: readonly Vec2[],
  walls: readonly Wall[],
  ends: readonly FreeEnd[] = [],
  straight?: readonly [Vec2, Vec2][],
  tall: readonly Wall[] = [],
  /** v44 (SPEC v44 D4): the pieces of wall windows run up out of into the level (throughPieces) */
  through: readonly Wall[] = [],
): Vec2[] {
  const grown = grownBy(tidyRing(polygon), walls, ends, straight)
  if (!grown) return [...polygon]
  // v43 (SPEC v43 rule W5): where an edge runs inside a wall rising through the level, it stops INSIDE_TALL short of
  // that wall's outer face, whatever its run reaches: the tall wall stands whole, no lip of floor on its face. Edges are
  // split where they enter such a wall only when one is held back.
  const held = [...tall, ...through]
  if (held.length) {
    const { ring, along } = splitAlong(tidyRing(polygon), held)
    const split = grownBy(ring, walls, ends, straight)
    const normals = outwardNormals(ring)
    const edge = (i: number) => [ring[i], ring[(i + 1) % ring.length]] as const
    const glazed = chordsOf(through)
    const capped = split?.reach.map((r, i) => {
      if (!along[i]) return r
      // v44 (SPEC v44 D4): along a window running up through the floor, a hair inside the wall's inner face, as a room's
      // slab stops along a tall wall: the floor's edge stands behind the glass.
      const inward = { x: -normals[i].x, z: -normals[i].z }
      if (through.length && alongStretches(...edge(i), glazed).length) return Math.min(r, SLAB_PROUD - faceAlong(through, ...edge(i), inward))
      return Math.min(r, (faceFrom(tall, ...edge(i), normals[i]) ?? faceAlong(tall, ...edge(i), normals[i])) - INSIDE_TALL)
    })
    if (split && capped?.some((r, i) => r < split.reach[i])) return simpleRing(grow(ring, (i) => capped[i], true))
  }
  return simpleRing(grow(grown.ring, (i) => grown.reach[i], true))
}

/** v43 (W5): an edge inside a wall rising through the level stops this far inside its outer face, metres */
const INSIDE_TALL = 0.001

/**
 * v43 (W5): how far along `direction` the face of a wall lying along edge p→q stands from the nearer of p and q, measured
 * to the face of each piece of the wall the edge runs along (an edge a centimetre off a wall's line, or a degree off it,
 * is along it too); the least of these, or null when no wall lies along the edge.
 */
function faceFrom(walls: readonly Wall[], p: Vec2, q: Vec2, direction: Vec2): number | null {
  let least: number | null = null
  for (const wall of walls) {
    const sides = wallSides(wall)
    const points = wallLine(wall, [])
    points.slice(1).forEach((b, k) => {
      const a = points[k]
      const length = distance(a, b)
      if (length <= SAME || !alongStretches(p, q, [[a, b]]).length) return
      // The piece's left normal (u.z, -u.x), as wallSides reads its left; the face on the side `direction` points to.
      const left = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
      const facing = left.x * direction.x + left.z * direction.z > 0
      const n = facing ? left : { x: -left.x, z: -left.z }
      const side = facing ? sides.left : sides.right
      const lean = n.x * direction.x + n.z * direction.z
      for (const r of [p, q]) {
        const reach = (side - ((r.x - a.x) * n.x + (r.z - a.z) * n.z)) / lean
        least = least === null ? reach : Math.min(least, reach)
      }
    })
  }
  return least
}

/** grownAlong's reach for each edge of the ring (W1-W3), or null when no edge runs along a wall. */
function grownBy(ring: Vec2[], walls: readonly Wall[], ends: readonly FreeEnd[], straight?: readonly [Vec2, Vec2][]): { ring: Vec2[]; reach: number[] } | null {
  const normals = outwardNormals(ring)
  const lines = linesOf(walls, ends)
  const edge = (i: number) => [ring[i], ring[(i + 1) % ring.length]] as const
  // A piece of one of the `straight` edges (all, when left out): a curve's chords take no end faces.
  const onStraight = (p: Vec2, q: Vec2) => !straight || straight.some(([a, b]) => onSegment(p, a, b) && onSegment(q, a, b))
  // An edge along a wall reaches its side face (carried on to a free end's face); one through a free end, that end's
  // face (F2b); the farther of the two when both.
  const own = ring.map((_, i) => {
    const side = faceBy(lines, ...edge(i), normals[i], 0)
    const end = onStraight(...edge(i)) ? freeEndReach(ends, ...edge(i), normals[i]) : 0
    return Math.max(side, end)
  })
  if (!own.some((r) => r > 0)) return null
  return { ring, reach: evenRuns(normals, own) }
}

/**
 * v43 (SPEC v43 rule W2): each edge's reach raised to the most of its run, the edges between two real corners (where
 * `grow` would meet them in a step, under 45°), so a reach changes only at a real corner. A ring with no real corner is
 * one run.
 */
function evenRuns(normals: readonly Vec2[], reach: readonly number[]): number[] {
  const count = reach.length
  // A real corner where edge i starts.
  const corner = normals.map((n, i) => {
    const before = normals[(i + count - 1) % count]
    return before.x * n.x + before.z * n.z <= STEP_BELOW + AT_45
  })
  const first = corner.indexOf(true)
  if (first < 0) return reach.map(() => Math.max(...reach))
  const even = [...reach]
  let start = first
  do {
    const run: number[] = []
    let i = start
    do {
      run.push(i)
      i = (i + 1) % count
    } while (!corner[i])
    const most = Math.max(...run.map((k) => reach[k]))
    for (const k of run) even[k] = most
    start = i
  } while (start !== first)
  return even
}

/**
 * v43 (SPEC v43 rule W3): the ring without the loops a hollow curve tighter than its reach folds into it: its largest
 * piece once the crossings are untied. The ring itself when nothing crosses, and when untying it would close a hole
 * (a slot drawn into the floor whose sides moved into each other): one ring cannot keep the hole open, so it stays as
 * it was moved, which still leaves the pocket uncovered.
 */
function simpleRing(ring: Vec2[]): Vec2[] {
  if (isSimplePolygon(ring)) return ring
  const { onGrid, back } = safeGrid([ring])
  try {
    const pieces = polygonClipping.union([onGrid(ring)])
    if (!pieces.length) return ring
    const largest = pieces.reduce((a, b) => (Math.abs(ringArea(b[0])) > Math.abs(ringArea(a[0])) ? b : a))
    return largest.length > 1 ? ring : cleaned(back(largest[0]))
  } catch {
    return ring
  }
}

/**
 * v43 (SPEC v43 rule W4): the outline grown over the walls below, less what its growth covers of the other floors flat
 * on its level (`beside`, as drawn on their own points): own ∪ (grown − beside), its largest piece, wound as `grown`.
 * `grown` itself when it covers none of them, or when the cut would leave a hole.
 */
export function clearOfBeside(own: readonly Vec2[], grown: Vec2[], beside: readonly (readonly Vec2[])[]): Vec2[] {
  const box = boxOf(grown)
  const hits = beside.filter((ring) => ring.length >= 3 && boxesMeet(box, boxOf(ring)))
  if (!hits.length) return grown
  const { onGrid, back } = safeGrid([own, grown, ...hits])
  try {
    const cut = polygonClipping.difference([onGrid(grown)], ...hits.map((ring): Polygon => [onGrid(ring)]))
    const pieces = polygonClipping.union([onGrid(own)], ...cut)
    if (!pieces.length) return grown
    const largest = pieces.reduce((a, b) => (Math.abs(ringArea(b[0])) > Math.abs(ringArea(a[0])) ? b : a))
    const ring = cleaned(back(largest[0]))
    if (largest.length > 1 || Math.abs(signedArea(ring)) >= Math.abs(signedArea(grown)) - 1e-9) return grown
    return Math.sign(signedArea(ring)) === Math.sign(signedArea(grown)) ? ring : ring.reverse()
  } catch {
    return grown
  }
}

type Box = [minX: number, minZ: number, maxX: number, maxZ: number]
const boxOf = (ring: readonly Vec2[]): Box =>
  ring.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.z), Math.max(b[2], p.x), Math.max(b[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])
const boxesMeet = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

/** A closed polygon-clipping ring's signed area. */
const ringArea = (ring: readonly [number, number][]) => signedArea(ring.slice(0, -1).map(([x, z]) => ({ x, z })))

/** a wall's top this close to a level's slab underside carries it */
const CARRIES = 0.01

/**
 * v42 (SPEC v42 rule F2): the walls of the level under this one whose tops carry this level's slab (within 1 cm): what
 * a floor drawn on this level rests on. None on the ground. A tall wall rising into this level is not one: the slab
 * stops short of it.
 */
export function restingWalls(doc: HouseDoc, levelId: Id): Wall[] {
  const index = levelIndex(doc, levelId)
  if (index < 1) return []
  const underside = levelBase(doc, levelId) - SLAB_THICKNESS
  return wallsOnLevel(doc, doc.levels[index - 1].id).filter((wall) => Math.abs(levelBase(doc, wall.levelId) + wallTop(doc, wall) - underside) <= CARRIES)
}

/** The walls a room is bounded by, as stored (a room may name a wall that has since gone). */
export const roomWalls = (doc: HouseDoc, ids: readonly Id[]): Wall[] => ids.flatMap((id) => (doc.walls[id] ? [doc.walls[id]] : []))

/** The walls rising into this level from below. */
export const risingInto = (doc: HouseDoc, levelId: Id): Wall[] => wallsOnLevel(doc, levelId).filter((wall) => wall.levelId !== levelId)

/**
 * The walls rising into this level from below, which its slabs stop short of. v44 (SPEC v44 D4): and the pieces of
 * wall a window runs up out of into it (throughPieces), where a room's slab stops inside the wall's inner face as along
 * a tall wall, so the floor's edge stands behind the glass. v56 (SPEC v56 rule 6): but where a floor lies on both sides of such
 * a window, on either kind of wall (heldAt).
 */
export function tallInto(doc: HouseDoc, levelId: Id): Wall[] {
  const { rising, through } = heldAt(doc, levelId)
  return [...rising, ...through]
}

/** v43 (SPEC v43 J3 f): a room whose floor is glass, whose slab slabOutline stands a hair past its walls' faces */
export function glassRoom(doc: HouseDoc, levelId: Id, room: Room): boolean {
  return roomFinishFor(doc, levelId, room)?.floor.kind === 'glass'
}

/**
 * True when this level's floor slab is solid at `p`: inside a room's slab outline (which reaches
 * the outer wall faces, so a wall's centre line under the room counts), and in no stair hole and
 * no void of this level. Always false on the ground, which has no slab. v5: decides whether an
 * opening below has "a floor above" (SPEC v5 Q5).
 */
export function slabCovers(doc: HouseDoc, levelId: Id, p: Vec2): boolean {
  return slabTest(doc, levelId)(p)
}

/** slabCovers for many points of one level: the outlines and holes are worked out once. */
export function slabTest(doc: HouseDoc, levelId: Id): (p: Vec2) => boolean {
  if (levelIndex(doc, levelId) < 1) return () => false
  const holes = slabHoles(doc, levelId)
  const tall = tallInto(doc, levelId)
  const outlines = roomsFor(doc, levelId).map((room) => slabOutline(room.polygon, tall, roomWalls(doc, room.wallIds), glassRoom(doc, levelId, room)))
  return (p) => !holes.some((hole) => pointInPolygon(p, hole)) && outlines.some((outline) => pointInPolygon(p, outline))
}

/**
 * What the stairs of the level below cut out of this level's slabs: only those whose top reaches this floor (v13
 * rule 17). A stair that ends short of it cuts nothing; each cut is as tall as the stair rises.
 */
export const stairHoles = (doc: HouseDoc, levelId: Id): Vec2[][] => ownedStairHoles(doc, levelId).map(({ ring }) => ring)

/** v56 (SPEC v56 rule 3): the same, each with its stair. */
export function ownedStairHoles(doc: HouseDoc, levelId: Id): OwnedHole[] {
  const index = levelIndex(doc, levelId)
  if (index < 1) return []
  const below = doc.levels[index - 1]
  return Object.values(doc.stairs)
    .filter((stair) => stair.levelId === below.id && reachesAbove(doc, stair))
    .map((stair) => ({ kind: 'stair', id: stair.id, ring: stairFootprint(stair, stairRise(doc, stair)) }))
}

/** What this level's own voids cut out of its slabs. */
export const voidHoles = (doc: HouseDoc, levelId: Id): Vec2[][] => ownedVoidHoles(doc, levelId).map(({ ring }) => ring)

/** v56 (SPEC v56 rule 3): the same, each with its void. */
export function ownedVoidHoles(doc: HouseDoc, levelId: Id): OwnedHole[] {
  const index = levelIndex(doc, levelId)
  if (index < 1) return []
  // Along a wall below, a void reaches the wall's far face: the wall stands up into the open
  // space, with no sliver of slab on top of it.
  const below = wallsOnLevel(doc, doc.levels[index - 1].id)
  // v39 (SPEC v39 rules 2 and 7): a void's outline with its curves.
  return Object.values(doc.voids)
    .filter((v) => v.levelId === levelId)
    .map((shape) => {
      const outline = floorOutline(shape)
      const { ring, along } = splitAlong(tidyRing(outline), below)
      const normals = outwardNormals(ring)
      const edge = (i: number) => [ring[i], ring[(i + 1) % ring.length]] as const
      return { kind: 'void', id: shape.id, ring: along.some(Boolean) ? grow(ring, (i) => (along[i] ? faceAlong(below, ...edge(i), normals[i]) : 0)) : tidyRing(outline) }
    })
}

/** Everything cut out of this level's slabs: the stair holes from below and the level's own voids. */
export const slabHoles = (doc: HouseDoc, levelId: Id): Vec2[][] => [...stairHoles(doc, levelId), ...voidHoles(doc, levelId)]

/** One piece of floor: its outer edge and the holes inside it. */
export interface Piece {
  outline: Vec2[]
  holes: Vec2[][]
}

/** The grid the clipper works on, in steps per metre: whole millimetres, then tenths of one. */
const COARSE = 1000
const FINE = 10000

const onGrid = (points: readonly Vec2[], steps: number): Polygon => [
  points.map((p) => [Math.round(p.x * steps), Math.round(p.z * steps)]),
]

/**
 * polygon-clipping can give up ("Unable to complete output ring") when an edge runs exactly through
 * another's corner, which a snapped 45° void does to a slab. Whole numbers make that rare, and no
 * shape tried has failed all three of these. Should one, the slab stays uncut rather than taking
 * the whole scene down on this and every later load.
 */
function difference(outline: readonly Vec2[], holes: readonly Vec2[][]): { steps: number; polygons: MultiPolygon } {
  const atOnce = (steps: number) => ({
    steps,
    polygons: polygonClipping.difference(onGrid(outline, steps), ...holes.map((hole) => onGrid(hole, steps))),
  })
  const oneByOne = () => ({
    steps: COARSE,
    polygons: holes.reduce<MultiPolygon>(
      (left, hole) => (left.length ? polygonClipping.difference(left, onGrid(hole, COARSE)) : left),
      [onGrid(outline, COARSE)],
    ),
  })
  for (const attempt of [() => atOnce(COARSE), () => atOnce(FINE), oneByOne]) {
    try {
      return attempt()
    } catch {
      // the next way in
    }
  }
  console.error('Could not cut these holes out of a slab', { outline, holes })
  // As the clipper would give it, without asking it again: positive area, the first point repeated.
  const ring = signedArea(outline) > 0 ? [...outline] : [...outline].reverse()
  return { steps: 1, polygons: [[[...ring, ring[0]].map((p) => [p.x, p.z])]] }
}

/**
 * The outline minus the union of the holes, as however many pieces are left. Holes may overlap,
 * touch, be concave, reach past the outline or run right across it. In what comes back no two edges
 * cross or lie on each other, outer rings wind with positive signedArea and holes the other way.
 */
export function slabPieces(outline: readonly Vec2[], holes: readonly Vec2[][]): Piece[] {
  const { steps, polygons } = difference(outline, holes)
  // v43 (SPEC v43 J3): a corner the clipper was given goes back where it was, off its grid, so a side along a wall's
  // face stays in that face; only the corners it makes (where edges cross) keep the grid.
  const given = new Map<string, Vec2>()
  for (const p of [...outline, ...holes.flat()]) {
    const key = `${Math.round(p.x * steps)},${Math.round(p.z * steps)}`
    if (!given.has(key)) given.set(key, p)
  }
  const back = ([x, z]: readonly [number, number]): Vec2 => {
    const p = Number.isInteger(x) && Number.isInteger(z) ? given.get(`${x},${z}`) : undefined
    return p ? { x: p.x, z: p.z } : { x: x / steps, z: z / steps }
  }
  return polygons.map((polygon) => {
    // The clipper repeats each ring's first point at its end.
    const [outer, ...inner] = withTouches(polygon.map((ring) => ring.slice(1))).map((ring) => ring.map(back))
    return { outline: outer, holes: inner }
  })
}

/**
 * v43 (SPEC v43 J3): the rings of one piece with every corner of another ring that lies inside one of their edges added
 * to that edge. The clipper may leave a hole touching the outline (or another hole) at a point inside an edge there;
 * the triangulation fills such a piece wrongly unless both rings have a corner at the touch. On the clipper's grid.
 */
function withTouches(rings: readonly (readonly [number, number])[][]): [number, number][][] {
  return rings.map((ring, r) =>
    ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const [dx, dz] = [q[0] - p[0], q[1] - p[1]]
      const length2 = dx * dx + dz * dz
      const inside = rings
        .flatMap((other, o) => (o === r ? [] : other))
        .map((c): [number, [number, number]] => [((c[0] - p[0]) * dx + (c[1] - p[1]) * dz) / length2, [c[0], c[1]]])
        .filter(([t, c]) => t > 1e-9 && t < 1 - 1e-9 && Math.abs((c[0] - p[0]) * dz - (c[1] - p[1]) * dx) <= 1e-6 * Math.sqrt(length2))
        .sort(([s], [t]) => s - t)
      return [[p[0], p[1]] as [number, number], ...inside.map(([, c]) => c)]
    }),
  )
}

const vectors = (ring: readonly Vec2[]) => ring.map((p) => new Vector2(p.x, p.z))

/** The pieces as triangles facing up. */
function floorOf(pieces: readonly Piece[]): [Vec2, Vec2, Vec2][] {
  return pieces.flatMap(({ outline, holes }) => {
    // The indices count through the outline and then each hole.
    const points = [outline, ...holes].flat()
    return ShapeUtils.triangulateShape(vectors(outline), holes.map(vectors)).map((face): [Vec2, Vec2, Vec2] => {
      const [a, b, c] = face.map((i) => points[i])
      // On x/z a positive area faces down.
      return signedArea([a, b, c]) > 0 ? [a, c, b] : [a, b, c]
    })
  })
}

/** Every edge of every ring, directed so that (-dz, dx) points away from the floor. */
function boundary(pieces: readonly Piece[]): [Vec2, Vec2][] {
  const rings = pieces.flatMap(({ outline, holes }) => [outline, ...holes])
  return rings.flatMap((ring) => ring.map((p, i): [Vec2, Vec2] => [ring[(i + 1) % ring.length], p]))
}

export interface SlabTriangles {
  /** x, y, z per corner, three corners per triangle */
  positions: Float32Array
  /** metres: u = x, v = z, as floorTriangles */
  uvs: Float32Array
  /** corner ranges: [0] the top, which takes the floor material; [1] the edge and underside, chalk */
  groups: [{ start: number; count: number }, { start: number; count: number }]
  /** v43: some side was left out beside a wall (slabTriangles' `beside` or `through`), so the solid is open there */
  open: boolean
  /** v56 (SPEC v56 rules 2 and 3): its sides on the plan, each whole, those left out too */
  sides: [Vec2, Vec2][]
}

/**
 * The closed solid, or solids, between heights `bottom` and `top`: the outline minus the holes. v43 (SPEC v43 J3): with
 * `beside` (the plan of the walls standing on the level's floor, floorWallBodies), a side is left out above the level's
 * floor (y = 0) wherever it lies in one of them or along its face (besideStretches): that wall's face is there. With
 * `through` (the walls of the levels below drawn through the slab's thickness, throughWallBodies), likewise under the
 * floor. The solid is then open there; a side none of them touches is drawn as before.
 */
export function slabTriangles(
  outline: readonly Vec2[],
  holes: readonly Vec2[][],
  bottom: number,
  top: number,
  beside: readonly (readonly Vec2[])[] = [],
  through: readonly (readonly Vec2[])[] = [],
): SlabTriangles {
  return slabSolid(slabPieces(outline, holes), bottom, top, beside, through)
}

/** slabTriangles of an outline its holes are already cut out of (slabPieces). */
export function slabSolid(
  pieces: readonly Piece[],
  bottom: number,
  top: number,
  beside: readonly (readonly Vec2[])[] = [],
  through: readonly (readonly Vec2[])[] = [],
): SlabTriangles {
  const corners: number[] = []
  const corner = (p: Vec2, y: number) => corners.push(p.x, y, p.z)
  const side = (p: Vec2, q: Vec2, low: number, high: number) => {
    corner(p, low)
    corner(q, low)
    corner(q, high)
    corner(p, low)
    corner(q, high)
    corner(p, high)
  }
  const floor = floorOf(pieces)
  for (const triangle of floor) for (const p of triangle) corner(p, top)
  const topCount = corners.length / 3
  // The ceiling: the same triangles, wound the other way.
  for (const [a, b, c] of floor) for (const p of [a, c, b]) corner(p, bottom)
  const level = Math.max(bottom, 0)
  let open = false
  const sides = boundary(pieces)
  for (const [p, q] of sides) {
    const gone = top > level ? besideStretches(beside, p, q) : []
    const under = bottom < level ? besideStretches(through, p, q) : []
    if (!gone.length && !under.length) {
      side(p, q, bottom, top)
      continue
    }
    open = true
    // Split where a stretch starts or ends, on both sides of the floor, so no piece has a corner inside another's edge.
    const at = (t: number): Vec2 => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
    const cuts = [...new Set([0, ...[...gone, ...under].flat().filter((t) => t > 1e-9 && t < 1 - 1e-9), 1])].sort((s, t) => s - t)
    const within = (stretches: [number, number][], t: number) => stretches.some(([s, u]) => s <= t && t <= u)
    for (let k = 1; k < cuts.length; k++) {
      const [from, to] = [at(cuts[k - 1]), at(cuts[k])]
      const middle = (cuts[k - 1] + cuts[k]) / 2
      if (bottom < level && !within(under, middle)) side(from, to, bottom, level)
      if (top > level && !within(gone, middle)) side(from, to, level, top)
    }
  }

  const positions = Float32Array.from(corners)
  const uvs = Float32Array.from(corners.filter((_, i) => i % 3 !== 1))
  return {
    positions,
    uvs,
    groups: [
      { start: 0, count: topCount },
      { start: topCount, count: positions.length / 3 - topCount },
    ],
    open,
    sides,
  }
}
