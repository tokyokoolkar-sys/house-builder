// v49 (round 2 Q1, round 3 Q1-Q2): a roof or floor that follows a room. Rooms are never stored (walls/rooms.ts), and a
// room's id (its wall ids) changes when a wall splits, so a link keeps the room's walls and the side of each it lies
// on, and every commit finds the face those walls alone close: a wall drawn inside the room leaves it whole over both
// halves, and it never grows into a neighbour. While a wall is gone it waits at its last shape; a room drawn back to
// that shape links it again. Pure: no store, no renderer.
import { distance, signedArea } from '../../core/geometry'
import { hangsOver, wallRisesInto } from '../../core/levels'
import type { HouseDoc, RoomWall, Vec2, Wall } from '../../core/types'
import { arcLength, closestAlong, pointAt, tangentAt } from '../walls/arc'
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
  const faces = facesOf(walls)
  faceCache.set(key, faces)
  if (faceCache.size > FACES_KEPT) faceCache.delete(faceCache.keys().next().value!)
  return faces
}

/** The walls a room of the level walks, with their sides: what a new link to it keeps (the Roof and Floor tools). */
export function linkTo(doc: Pick<HouseDoc, 'walls'>, room: Pick<Room, 'outline' | 'wallIds'>): RoomWall[] {
  const walls = room.wallIds.map((id) => wallOf(doc, id)).filter((wall): wall is Wall => wall !== undefined)
  const face = facesOf(walls).find((one) => sameRing(one.outline, room.outline))
  return face ? face.walls.map((wall) => ({ ...wall })) : []
}

/**
 * The room of the level whose outline is `ring`, corner for corner, either way round and from any corner (`shape` makes
 * a room's outline into the part's kind first, as a roof takes it): the room a waiting part's last shape sits on, so a
 * wall drawn back links it again, and the room an old roof sits exactly on (Follow room).
 */
export function roomUnder(doc: HouseDoc, levelId: string, ring: Ring, shape: (outline: Room['outline']) => Room['outline'] = (outline) => outline): Face | null {
  for (const room of roomsFor(doc, levelId)) {
    if (!sameRing(shape(room.outline), ring)) continue
    const walls = room.wallIds.map((id) => wallOf(doc, id)).filter((wall): wall is Wall => wall !== undefined)
    const face = facesOf(walls).find((one) => sameRing(shape(one.outline), ring))
    if (face) return face
  }
  return null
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

/** Whether `wall` lies along `old`'s line (its middle on it, running with or against it): null when not, else turned. */
function along(old: Wall, wall: Wall): boolean | null {
  const middle = pointAt(wall, arcLength(wall) / 2)
  const at = closestAlong(old, middle)
  if (distance(pointAt(old, at), middle) > SAME) return null
  const t = tangentAt(old, at)
  const u = tangentAt(wall, arcLength(wall) / 2)
  if (Math.abs(t.x * u.z - t.z * u.x) > 1e-6) return null
  return t.x * u.x + t.z * u.z < 0
}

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
      if (!old || (now && unchanged(old, now))) continue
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

