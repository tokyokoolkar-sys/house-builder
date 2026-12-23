// v22 (SPEC v22 N1, N2): room names. A name is pinned by a point, as a finish is, and found again by it: it names the
// smallest room of its level containing the point. Naming never creates or changes a RoomFinish.
import { pointInPolygon, signedArea } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, RoomLabel, RoomSelection, Vec2 } from '../../core/types'
import type { Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'
import { roomAt } from './roomFinish'
import { roomName } from './roomName'

/** Every label of the level whose point lies in this room (and in no smaller room), by id. */
function labelsIn(doc: HouseDoc, levelId: Id, room: Room): RoomLabel[] {
  const rooms = roomsFor(doc, levelId)
  return Object.values(doc.roomLabels)
    .filter((label) => label.levelId === levelId && roomAt(rooms, label.at)?.id === room.id)
    .sort((p, q) => (p.id < q.id ? -1 : 1))
}

/** The label naming this room of the level: the first by id whose point lies in it (and in no smaller room). */
export function labelFor(doc: HouseDoc, levelId: Id, room: Room): RoomLabel | undefined {
  return labelsIn(doc, levelId, room)[0]
}

/** The name of the room under the selection's point; '' when it has none, or when no room is there. */
export function selectedName(doc: HouseDoc, selection: RoomSelection): string {
  const room = roomAt(roomsFor(doc, selection.levelId), selection.at)
  return room ? (labelFor(doc, selection.levelId, room)?.name ?? '') : ''
}

/**
 * Names the room under the selection's point, one undo step: edits its label, or pins a new one at the point; an
 * empty name removes the label. Nothing happens (false) when the name is unchanged or no room is there.
 *
 * Several labels can lie in one room (a dividing wall removed): only the first is shown, so an empty name removes
 * them all (else clearing would bring the next one's name back), and a new name is written to the shown one and the
 * others are removed, in the same undo step.
 */
export function nameRoom(selection: RoomSelection, raw: string): boolean {
  const { doc, commit } = useHouse.getState()
  const { levelId, at } = selection
  const room = roomAt(roomsFor(doc, levelId), at)
  if (!room) return false
  const [label, ...others] = labelsIn(doc, levelId, room)
  const name = roomName(raw)
  if ((label?.name ?? '') === name) return false
  if (!name) commit('Unname room', (draft) => [label, ...others].forEach(({ id }) => delete draft.roomLabels[id]))
  else if (label)
    commit('Name room', (draft) => {
      draft.roomLabels[label.id].name = name
      others.forEach(({ id }) => delete draft.roomLabels[id])
    })
  else {
    const id = crypto.randomUUID()
    commit('Name room', (draft) => void (draft.roomLabels[id] = { id, levelId, at: { x: at.x, z: at.z }, name }))
  }
  return true
}

/** How finely the room's box is searched for the point farthest from its walls. */
const POLE_GRID = 24

/** The distance from p to the nearest edge of the ring. */
function edgeDistance(p: Vec2, ring: readonly Vec2[]): number {
  let best = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz))
  })
  return best
}

/**
 * Near the room's pole of inaccessibility (the inside point farthest from its edges, and from `others`' when given), found on a grid over its box
 * and then on a finer grid around the best cell. `inside` says which points count (a nested room's are not its
 * outer room's). Undefined when no grid point is inside.
 */
function pole(ring: readonly Vec2[], inside: (p: Vec2) => boolean, others: readonly (readonly Vec2[])[] = []): Vec2 | undefined {
  const xs = ring.map((p) => p.x)
  const zs = ring.map((p) => p.z)
  let box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
  let best: { p: Vec2; d: number } | undefined
  for (let pass = 0; pass < 2; pass++) {
    const stepX = (box.maxX - box.minX) / POLE_GRID
    const stepZ = (box.maxZ - box.minZ) / POLE_GRID
    for (let i = 0; i <= POLE_GRID; i++) {
      for (let j = 0; j <= POLE_GRID; j++) {
        const p = { x: box.minX + stepX * i, z: box.minZ + stepZ * j }
        if (!inside(p)) continue
        const d = Math.min(edgeDistance(p, ring), ...others.map((other) => edgeDistance(p, other)))
        if (!best || d > best.d) best = { p, d }
      }
    }
    if (!best) return undefined
    box = { minX: best.p.x - stepX, maxX: best.p.x + stepX, minZ: best.p.z - stepZ, maxZ: best.p.z + stepZ }
  }
  return best?.p
}

/** The middle of the ring's area. */
function centroid(ring: readonly Vec2[]): Vec2 {
  const area = signedArea(ring)
  let x = 0
  let z = 0
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const cross = a.x * b.z - b.x * a.z
    x += (a.x + b.x) * cross
    z += (a.z + b.z) * cross
  })
  return area === 0 ? { ...ring[0] } : { x: x / (6 * area), z: z / (6 * area) }
}

/** The centroid is used while it is at least this share of the pole's distance from the walls. */
const CENTROID_SHARE = 0.75

/** The smaller rooms that lie inside this one, and whether a point is in it and in none of them (as roomAt would say, cheaply). */
function within(room: Room, rooms: readonly Room[]) {
  const size = Math.abs(signedArea(room.polygon))
  const nested = rooms.filter(
    (other) => other.id !== room.id && Math.abs(signedArea(other.polygon)) < size && other.polygon.every((p) => pointInPolygon(p, room.polygon)),
  )
  return { nested, inside: (p: Vec2) => pointInPolygon(p, room.polygon) && !nested.some((other) => pointInPolygon(p, other.polygon)) }
}

/** v51: where a light hangs in the room: where its name stands, but clear of the walls of the rooms inside it too. */
export function lightPoint(room: Room, rooms: readonly Room[]): Vec2 {
  const { nested, inside } = within(room, rooms)
  const clear = nested.length > 0 && pole(room.polygon, inside, nested.map((other) => other.polygon))
  return clear || labelPoint(room, rooms)
}

/**
 * Where the room's name and area are written: its label's point when it has one; else its centroid when that is
 * inside and well clear of the walls (a plain room's middle); else its pole of inaccessibility (an L's widest
 * part); else the centroid if inside; else its first corner.
 */
export function labelPoint(room: Room, rooms: readonly Room[], label?: RoomLabel): Vec2 {
  if (label) return { ...label.at }
  const { inside } = within(room, rooms)
  const found = pole(room.polygon, inside)
  const middle = centroid(room.polygon)
  const clear = inside(middle)
  if (found && (!clear || edgeDistance(middle, room.polygon) < CENTROID_SHARE * edgeDistance(found, room.polygon))) return found
  return clear ? middle : { ...room.polygon[0] }
}
