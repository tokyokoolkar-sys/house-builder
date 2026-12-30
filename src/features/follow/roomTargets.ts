// v49 (round 3 Q1): what the Room modes read before they link a roof or floor to rooms: how much of a room something
// covers already, and the level's rooms gathered as Whole level covers them (touching rooms as one, round a courtyard
// one by one). Read by the Roof and Floor tools, never by the settle.
import type { MultiPolygon } from 'polygon-clipping'
import { signedArea } from '../../core/geometry'
import { hasLevelAbove, levelAbove } from '../../core/levels'
import type { HouseDoc, Id, RoomWall, Vec2 } from '../../core/types'
import { floorOutline } from '../floors/floorOutline'
import { resolveSmooth } from '../roofs/smoothPoints'
import { sampleOutline } from '../roofs/outline'
import type { Face, Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'
import { clipped } from './clip'
import { byWall } from './pairs'
import { foundRoom, linkTo } from './roomLink'

/**
 * A room at least half under other outlines is covered ("Already has a roof", "Already has a floor"): a neighbour's
 * roof meets it on a shared wall's centre line and covers none of it, a canopy strip along a wall a sliver.
 */
export const COVERED_SHARE = 0.5

type Outline = readonly Vec2[]

const asPolygon = (ring: Outline): [number, number][][] => [ring.map((p): [number, number] => [p.x, p.z])]
const ringArea = (ring: readonly [number, number][]) => Math.abs(signedArea(ring.map(([x, z]) => ({ x, z }))))
const areaOf = (shape: MultiPolygon) =>
  shape.reduce((sum, polygon) => polygon.reduce((part, ring, i) => part + (i === 0 ? ringArea(ring) : -ringArea(ring)), sum), 0)

/** The share of `ring` lying under any of `covers`, 0 to 1 (0 when the clip cannot be made). */
export function coveredShare(ring: Outline, covers: readonly Outline[]): number {
  const whole = Math.abs(signedArea(ring))
  const near = covers.filter((cover) => cover.length >= 3 && overlapsBox(ring, cover))
  if (whole === 0 || near.length === 0) return 0
  try {
    return Math.min(1, Math.max(0, 1 - areaOf(clipped('difference', asPolygon(ring), ...near.map(asPolygon))) / whole))
  } catch {
    return 0
  }
}

export const isCovered = (ring: Outline, covers: readonly Outline[]): boolean => coveredShare(ring, covers) >= COVERED_SHARE

const boxOf = (ring: Outline) => ({
  x0: Math.min(...ring.map((p) => p.x)),
  x1: Math.max(...ring.map((p) => p.x)),
  z0: Math.min(...ring.map((p) => p.z)),
  z1: Math.max(...ring.map((p) => p.z)),
})
function overlapsBox(p: Outline, q: Outline): boolean {
  const a = boxOf(p)
  const b = boxOf(q)
  return a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1
}

/** The roofs of the level as the outlines they stand on, their Smooth points as drawn. */
export function roofsOn(doc: HouseDoc, levelId: Id): Vec2[][] {
  return Object.values(doc.roofs)
    .filter((roof) => roof.levelId === levelId)
    .map((roof) => {
      const { nodes, bulges } = roof.smooth?.some(Boolean) ? resolveSmooth([...roof.nodes], [...roof.bulges], roof.smooth) : roof
      return sampleOutline(nodes, bulges)
    })
}

/** What stands on the level directly above: its rooms, each with its slab (floors/AutoFloors), and its floors. */
export function levelAboveOver(doc: HouseDoc, levelId: Id): Vec2[][] {
  const above = hasLevelAbove(doc, levelId) ? levelAbove(doc, levelId) : null
  if (!above) return []
  const floors = Object.values(doc.floors).filter((floor) => floor.levelId === above.id)
  return [...roomsAbove(doc, levelId), ...floors.map((floor) => floorOutline(floor))]
}

/** Its rooms alone. */
export function roomsAbove(doc: HouseDoc, levelId: Id): Vec2[][] {
  const above = hasLevelAbove(doc, levelId) ? levelAbove(doc, levelId) : null
  return above ? roomsFor(doc, above.id).map((room) => room.polygon) : []
}

/**
 * Where the level above's slab is cut open over this level (its voids, core/types Void): a court under one is open to
 * the sky (as the Optical Glass House's), so Whole level leaves it unroofed and roofs the rooms round it one by one.
 */
export function openAbove(doc: HouseDoc, levelId: Id): Vec2[][] {
  // A split level starting lower is not over this one, as for levelAboveOver.
  const above = hasLevelAbove(doc, levelId) ? levelAbove(doc, levelId) : null
  return above ? openAt(doc, above.id) : []
}

/** The voids cut in a level's own slab. */
export const openAt = (doc: HouseDoc, levelId: Id): Vec2[][] =>
  Object.values(doc.voids)
    .filter((hole) => hole.levelId === levelId)
    .map((hole) => sampleOutline(hole.nodes, hole.nodes.map((_, i) => hole.bulges?.[i] ?? 0)))

/** One roof's or floor's worth of rooms for Whole level: the walls its link keeps, the face they close, its rooms. */
export interface RoomGroup {
  room: RoomWall[]
  face: Face
  rooms: Room[]
}

const areaOfRoom = (room: Pick<Room, 'polygon'>) => Math.abs(signedArea(room.polygon))

/**
 * Round 2 Q4, round 3 Q1: `rooms` gathered as Whole level covers them, largest first. A room inside another of them is
 * left to that one's roof. Rooms sharing a wall are one group, linked to the walls only one of them walks (its
 * outside, with that room's side); a group whose outside walls close more than its rooms (round a courtyard, or a room
 * left out) is its rooms one by one, as a roof has no hole.
 */
export function roomGroups(doc: HouseDoc, levelId: Id, rooms: readonly Room[]): RoomGroup[] {
  const kept = rooms.filter((room) => !rooms.some((other) => other !== room && areaOfRoom(other) > areaOfRoom(room) && isCovered(room.polygon, [other.polygon])))
  const links = kept.map((room) => linkTo(doc, room))
  const parent = kept.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  const holder = new Map<Id, number>()
  links.forEach((link, i) =>
    link.forEach(({ id }) => {
      const j = holder.get(id)
      if (j === undefined) holder.set(id, i)
      else parent[root(i)] = root(j)
    }),
  )
  const members = new Map<number, number[]>()
  kept.forEach((_, i) => members.set(root(i), [...(members.get(root(i)) ?? []), i]))
  const groups: RoomGroup[] = []
  const alone = (i: number) => {
    const face = foundRoom(doc, { source: levelId, room: links[i] })
    if (face) groups.push({ room: face.walls.map((wall) => ({ ...wall })), face, rooms: [kept[i]] })
  }
  for (const group of members.values()) {
    if (group.length === 1) {
      alone(group[0])
      continue
    }
    const sides = new Map<Id, Set<RoomWall['side']>>()
    for (const i of group) for (const { id, side } of links[i]) sides.set(id, (sides.get(id) ?? new Set()).add(side))
    const outside = [...sides].filter(([, both]) => both.size === 1).map(([id, one]): RoomWall => ({ id, side: [...one][0] })).sort(byWall)
    const face = outside.length > 0 ? foundRoom(doc, { source: levelId, room: outside }) : null
    const area = group.reduce((sum, i) => sum + areaOfRoom(kept[i]), 0)
    if (face && Math.abs(areaOfRoom(face) - area) <= 1e-6 * Math.max(1, area)) groups.push({ room: face.walls.map((wall) => ({ ...wall })), face, rooms: group.map((i) => kept[i]) })
    else group.forEach(alone)
  }
  return groups.sort((p, q) => areaOfRoom(q.face) - areaOfRoom(p.face))
}
