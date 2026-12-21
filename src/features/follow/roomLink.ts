// v49 (round 2 Q1, round 3 Q1-Q2): a roof or floor that follows a room. Rooms are never stored (walls/rooms.ts), and a
// room's id (its wall ids) changes when a wall splits, so a link keeps the room's walls and the side of each it lies
// on, and every commit finds the face those walls alone close: a wall drawn inside the room leaves it whole over both
// halves, and it never grows into a neighbour. While a wall is gone it waits at its last shape; walls drawn back round
// that shape link it again. No renderer; the level's rooms come from walls/useRooms' cache.
import { distance, signedArea } from '../../core/geometry'
import { hangsOver, wallRisesInto } from '../../core/levels'
import type { HouseDoc, Id, RoomWall, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, closestAlong, pointAt, tangentAt, type Curve } from '../walls/arc'
import { facesOf, type Face, type Room } from '../walls/rooms'
import { opposite } from '../walls/thickness'
import { roomsFor } from '../walls/useRooms'
import { byWall, isRoomFollower, type RoomFollower } from './pairs'

export { isRoomFollower, type RoomFollower } from './pairs'

/** An outline as a room's: corners, and each edge's bend from it to the next. */
export interface Ring {
  nodes: readonly Vec2[]
  bulges: readonly number[]
}

/** metres: a point this near is the same point, a part's stored corner and a room's */
const SAME = 1e-5


/** Whether two lists name the same walls on the same sides, in order. */
export const sameWalls = (p: readonly RoomWall[], q: readonly RoomWall[]) => p.length === q.length && p.every((wall, i) => wall.id === q[i].id && wall.side === q[i].side)

const wallOf = (doc: Pick<HouseDoc, 'walls'>, id: string): Wall | undefined => (Object.hasOwn(doc.walls, id) ? doc.walls[id] : undefined)

/**
 * The face the link's walls close, as they stand now: the one walking every one of them (where they close two, as round
 * a room's inner ring, the one walking the most on their sides, then the larger). Null while one is gone or off the
 * link's level, or they close none (an opened room, a merge, a wall end dragged back): the part waits.
 */
export function foundRoom(doc: HouseDoc, link: Pick<RoomFollower, 'source' | 'room'>): Face | null {
  const ids = [...new Set(link.room.map((wall) => wall.id))]
  const walls = ids.map((id) => wallOf(doc, id))
  if (ids.length === 0 || walls.some((wall) => !wall || !closesRoomsOn(doc, wall, link.source))) return null
  const faces = facesOfWalls(walls as Wall[]).filter((face) => ids.every((id) => face.walls.some((wall) => wall.id === id)))
  if (faces.length <= 1) return faces[0] ?? null
  const kept = (face: Face) => face.walls.filter((wall) => link.room.some((one) => one.id === wall.id && one.side === wall.side)).length
  const size = (face: Face) => Math.abs(signedArea(face.polygon))
  return faces.reduce((best, face) => (kept(face) > kept(best) || (kept(face) === kept(best) && size(face) > size(best)) ? face : best))
}

/** Faces read lately, by their walls' ids and lines: a commit leaves most rooms' walls as they were (rule 21's budget). */
const faceCache = new Map<string, Face[]>()
const FACES_KEPT = 512

/** facesOf, the same faces again for the same walls (never changed by a reader: each copies what it keeps). */
function facesOfWalls(walls: readonly Wall[]): Face[] {
  const key = walls.map((w) => `${w.id}:${w.a.x},${w.a.z},${w.b.x},${w.b.z},${w.bulge ?? 0}`).join(';')
  const known = faceCache.get(key)
  if (known) {
    faceCache.delete(key)
    faceCache.set(key, known)
    return known
  }
  // Frozen: every reader gets these same objects, so one that wrote to them would change every later settle.
  const faces = facesOf(walls).map(frozen)
  faceCache.set(key, faces)
  if (faceCache.size > FACES_KEPT) faceCache.delete(faceCache.keys().next().value!)
  return faces
}

function frozen<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) frozen(item)
    Object.freeze(value)
  }
  return value
}

/** The walls a room of the level walks, with their sides: what a new link to it keeps (the Roof and Floor tools). */
export function linkTo(doc: Pick<HouseDoc, 'walls'>, room: Pick<Room, 'outline' | 'wallIds'>): RoomWall[] {
  const walls = room.wallIds.map((id) => wallOf(doc, id)).filter((wall): wall is Wall => wall !== undefined)
  const face = facesOf(walls).find((one) => sameRing(one.outline, room.outline))
  return face ? face.walls.map((wall) => ({ ...wall })) : []
}

type Shape = (outline: Room['outline']) => Room['outline']
const asIs: Shape = (outline) => outline

/**
 * The one room of the level whose outline as a link draws it (`shape` makes it into the part's kind, as a roof takes
 * it) is `ring`, corner for corner, either way round and from any corner: the room an old roof sits exactly on
 * (round 2 Q2, Follow room).
 */
export function roomUnder(doc: HouseDoc, levelId: string, ring: Ring, shape: Shape = asIs): Face | null {
  for (const room of roomsFor(doc, levelId)) {
    if (!sameRing(shape(linkOutline(room.outline)), ring)) continue
    const walls = room.wallIds.map((id) => wallOf(doc, id)).filter((wall): wall is Wall => wall !== undefined)
    const face = facesOf(walls).find((one) => sameRing(shape(linkOutline(one.outline)), ring))
    if (face) return face
  }
  return null
}

/**
 * The face the level's walls lying along `ring` close, when its outline as a link draws it is `ring`: how a waiting
 * part links again once walls close round its last shape, whether one room fills it now or several (a partition drawn
 * while it waited, a Whole level roof's).
 */
export function faceAlong(doc: HouseDoc, levelId: string, ring: Ring, shape: Shape = asIs): Face | null {
  const n = ring.nodes.length
  if (n === 0) return null
  const edges: Curve[] = ring.nodes.map((a, i) => ({ a, b: ring.nodes[(i + 1) % n], bulge: ring.bulges[i] ?? 0 }))
  const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
  for (const p of edges.flatMap((edge) => [edge.a, pointAt(edge, arcLength(edge) / 2)])) {
    box.x0 = Math.min(box.x0, p.x - 1)
    box.x1 = Math.max(box.x1, p.x + 1)
    box.z0 = Math.min(box.z0, p.z - 1)
    box.z1 = Math.max(box.z1, p.z + 1)
  }
  const inBox = (p: Vec2) => p.x >= box.x0 && p.x <= box.x1 && p.z >= box.z0 && p.z <= box.z1
  const walls = Object.values(doc.walls).filter(
    (wall) => inBox(wall.a) && inBox(wall.b) && closesRoomsOn(doc, wall, levelId) && edges.some((edge) => overlaps(edge, wall)),
  )
  if (walls.length === 0) return null
  return facesOf(walls).find((face) => sameRing(shape(linkOutline(face.outline)), ring)) ?? null
}

/**
 * A room's outline as a link draws it: neighbouring arcs of one circle merged, as a straight run through a junction
 * already is (walls/rooms outlineOf), so a wall meeting a curved one adds no corner to the roof or floor and takes
 * none of its overhangs; never below 2 corners (a round room).
 */
export function linkOutline(outline: Ring): Room['outline'] {
  const nodes = outline.nodes.map((p) => ({ x: p.x, z: p.z }))
  const bulges = outline.nodes.map((_, i) => outline.bulges[i] ?? 0)
  for (let i = 0; nodes.length > 2 && i < nodes.length; ) {
    const j = (i + 1) % nodes.length
    const k = (j + 1) % nodes.length
    const p = arcOf({ a: nodes[i], b: nodes[j], bulge: bulges[i] })
    const q = arcOf({ a: nodes[j], b: nodes[k], bulge: bulges[j] })
    const sweep = p && q ? p.sweep + q.sweep : 0
    const oneCircle = p && q && Math.sign(p.sweep) === Math.sign(q.sweep) && distance(p.center, q.center) < SAME && Math.abs(p.radius - q.radius) < SAME
    if (!oneCircle || Math.abs(sweep) >= 2 * Math.PI - 1e-9) {
      i++
      continue
    }
    // A bend is the arc's height off its chord (walls/arc arcOf): a sweep of s over a chord c stands c/2 tan(s/4) off it.
    bulges[i] = Math.sign(sweep) * (distance(nodes[i], nodes[k]) / 2) * Math.tan(Math.abs(sweep) / 4)
    nodes.splice(j, 1)
    bulges.splice(j, 1)
    if (j < i) i--
  }
  return { nodes, bulges }
}

/** Each edge of `ring` and the walls among `ids` lying along it in `doc`: the walls a part's edges stand on. */
export function edgeWalls(doc: Pick<HouseDoc, 'walls'>, ring: Ring, ids: readonly Id[]): Id[][] {
  const walls = [...new Set(ids)].map((id) => wallOf(doc, id)).filter((wall): wall is Wall => wall !== undefined)
  const n = ring.nodes.length
  return ring.nodes.map((a, i) => {
    const edge: Curve = { a, b: ring.nodes[(i + 1) % n], bulge: ring.bulges[i] ?? 0 }
    return walls.filter((wall) => overlaps(edge, wall)).map((wall) => wall.id)
  })
}

/**
 * Decision 6: the outline numbered as the part's edges were, edge 0 on the wall the part's edge 0 stood on and running
 * towards the wall its edge 1 stood on, so each edge keeps its wall (its overhang, a gable's ridge, a shed's high side)
 * through a move, a turn or a mirror of the walls alone; a mirror winds it the other way, as each wall's neighbours
 * are. `walls`: the walls along each edge of `outline`; `was`: those under each of the part's edges where it last
 * stood. With none found (a new link, a part's edges on no wall of it), wound as the part is from its nearest corner.
 */
export function numbered(outline: Ring, walls: readonly (readonly Id[])[], was: readonly (readonly Id[])[] | undefined, own?: Ring): Ring {
  const n = outline.nodes.length
  const at = (i: number) => ((i % n) + n) % n
  const shares = (i: number, k: number) => walls[at(i)].some((id) => was![k].includes(id))
  const start = was && was.length > 0 && n > 0 ? walls.findIndex((_, i) => shares(i, 0)) : -1
  if (start < 0) return anchored(outline, own)
  const score = (way: 1 | -1) => was!.reduce((sum, _, k) => sum + (k > 0 && shares(start + way * k, k) ? 1 : 0), 0)
  const ahead = score(1) - score(-1)
  const forward = ahead !== 0 ? ahead > 0 : !own || Math.sign(ringArea(outline)) === Math.sign(ringArea(own))
  if (forward) return rotated(outline, start)
  return {
    nodes: Array.from({ length: n }, (_, k) => ({ ...outline.nodes[at(start + 1 - k)] })),
    bulges: Array.from({ length: n }, (_, k) => -(outline.bulges[at(start - k)] ?? 0) + 0),
  }
}

/** The ring walked the other way from its first corner: each edge's bend turned over. */
function reversed(ring: Ring): Ring {
  const n = ring.nodes.length
  return {
    nodes: [ring.nodes[0], ...ring.nodes.slice(1).reverse()].map((p) => ({ ...p })),
    bulges: Array.from({ length: n }, (_, i) => -(ring.bulges[n - 1 - i] ?? 0) + 0),
  }
}

/** The ring started at corner `from`. */
const rotated = (ring: Ring, from: number): Ring => ({
  nodes: [...ring.nodes.slice(from), ...ring.nodes.slice(0, from)].map((p) => ({ ...p })),
  bulges: [...ring.bulges.slice(from), ...ring.bulges.slice(0, from)].map((b) => b ?? 0),
})

const ringArea = (ring: Ring) => signedArea(ring.nodes as Vec2[])

/** Whether two rings are one outline: the same corners and bends, from any corner, either way round. */
export function sameRing(a: Ring, b: Ring): boolean {
  if (a.nodes.length !== b.nodes.length || a.nodes.length === 0) return false
  const same = (p: Ring, q: Ring) =>
    p.nodes.every((node, i) => distance(node, q.nodes[i]) < SAME) && p.nodes.every((_, i) => Math.abs((p.bulges[i] ?? 0) - (q.bulges[i] ?? 0)) < SAME)
  for (const way of [a, reversed(a)])
    for (let from = 0; from < way.nodes.length; from++) if (distance(way.nodes[from], b.nodes[0]) < SAME && same(rotated(way, from), b)) return true
  return false
}

/**
 * The outline wound as the part is and started at the corner nearest its first, so its edges keep their numbers
 * through a split or a move (the first edge a gable's ridge or a shed's high side reads, each edge's overhang). As
 * found when there is no part yet.
 */
export function anchored(outline: Ring, own?: Ring): Ring {
  if (!own || own.nodes.length === 0 || outline.nodes.length === 0) return rotated(outline, 0)
  const wound = Math.sign(ringArea(outline)) === Math.sign(ringArea(own)) ? outline : reversed(outline)
  const first = own.nodes[0]
  const from = wound.nodes.reduce((best, p, i) => (distance(p, first) < distance(wound.nodes[best], first) ? i : best), 0)
  return rotated(wound, from)
}

/** Whether the wall closes rooms on the level, as roomsFor reads them (useRooms roomWalls): a tall wall from below too. */
const closesRoomsOn = (doc: HouseDoc, wall: Wall, levelId: string) =>
  (wall.levelId === levelId || wallRisesInto(doc, wall, levelId)) && !hangsOver(doc, wall, levelId)

/**
 * Whether `wall` lies along `old`'s line (its quarter points and middle on it, running with or against it): null when
 * not, else turned. The quarter points keep out a wall touching an arc's line at one point (a tangent).
 */
function along(old: Curve, wall: Curve): boolean | null {
  if (!(old.bulge ?? 0) && !(wall.bulge ?? 0)) return straightAlong(old, wall)
  const length = arcLength(wall)
  for (const share of [0.25, 0.75]) {
    const p = pointAt(wall, length * share)
    if (distance(pointAt(old, closestAlong(old, p)), p) > SAME) return null
  }
  const middle = pointAt(wall, length / 2)
  const at = closestAlong(old, middle)
  if (distance(pointAt(old, at), middle) > SAME) return null
  const t = tangentAt(old, at)
  const u = tangentAt(wall, length / 2)
  if (Math.abs(t.x * u.z - t.z * u.x) > 1e-6) return null
  return t.x * u.x + t.z * u.z < 0
}

/** `along` for two straight lines: both ends of `wall` on `old`, and its length more than none. */
function straightAlong(old: Curve, wall: Curve): boolean | null {
  const dx = old.b.x - old.a.x
  const dz = old.b.z - old.a.z
  const length = Math.hypot(dx, dz)
  if (length <= SAME || distance(wall.a, wall.b) <= SAME) return null
  const off = (p: Vec2) => Math.abs((p.x - old.a.x) * dz - (p.z - old.a.z) * dx) / length
  const at = (p: Vec2) => ((p.x - old.a.x) * dx + (p.z - old.a.z) * dz) / length
  for (const p of [wall.a, wall.b]) if (off(p) > SAME || at(p) < -SAME || at(p) > length + SAME) return null
  return (wall.b.x - wall.a.x) * dx + (wall.b.z - wall.a.z) * dz < 0
}

/** Whether a wall and a part's edge lie along one another, either within the other (a half-circle roof's diameter is two edges on one wall). */
const overlaps = (edge: Curve, wall: Curve) => along(edge, wall) !== null || along(wall, edge) !== null

const unchanged = (p: Wall, q: Wall) => p.a.x === q.a.x && p.a.z === q.a.z && p.b.x === q.b.x && p.b.z === q.b.z && (p.bulge ?? 0) === (q.bulge ?? 0)

/**
 * Round 3 Q2, through one commit (as v48's repointWalls keeps a wall follower's face): a wall of the link split, joined
 * or redrawn gives way to every wall now lying along its line, each with the side its face keeps; a wall a join turned
 * end for end (it keeps its id, maybe reversed, and is longer) keeps the room's side by swapping it. A wall moved
 * elsewhere, or that a group turned or mirrored onto its own line, keeps its side: its faces went round with it.
 */
export function repointRooms(before: HouseDoc, draft: HouseDoc): void {
  for (const follower of Object.values(draft.followers ?? {})) {
    if (!isRoomFollower(follower)) continue
    const next = new Map<string, RoomWall>()
    const add = (id: string, side: RoomWall['side']) => next.set(`${id}|${side}`, { id, side })
    for (const entry of follower.room) {
      const old = wallOf(before, entry.id)
      const now = wallOf(draft, entry.id)
      if (now) {
        const turned = old && along(now, old) === true && Math.abs(arcLength(now) - arcLength(old)) > 1e-6
        add(entry.id, turned ? opposite(entry.side) : entry.side)
      }
      // Heirs only for a wall gone, or shrunk along its own line (split): one moved elsewhere has none, though another
      // wall may stand where it was (a room moved by its own width).
      if (!old || (now && (unchanged(old, now) || along(old, now) === null))) continue
      for (const wall of Object.values(draft.walls)) {
        if (wall.id === entry.id || !closesRoomsOn(draft, wall, follower.source)) continue
        const turned = along(old, wall)
        if (turned !== null) add(wall.id, turned ? opposite(entry.side) : entry.side)
      }
    }
    const room = [...next.values()].sort(byWall)
    if (!sameWalls(room, follower.room)) draft.followers![follower.id] = { ...follower, room }
  }
}

