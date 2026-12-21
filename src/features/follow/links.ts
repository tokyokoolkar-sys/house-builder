// v48 (SPEC v48 rules 1-3, 8): the bookkeeping of followers: which parts are a follower's, which record is its source,
// the order a chain settles in, and what is dropped when a link no longer holds. Pure: no store, no renderer.
import type { Column, FloorShape, Follower, HouseDoc, Id, Level, Railing, RoofShape, Wall } from '../../core/types'
import { isRoomFollower, PAIRS, type PartKind, type RoomFollower, type SourceKind } from './pairs'

/** Whether any wall a room link names is still in the house: with none, the link goes and its part stays (v49 round 3 Q2). */
const anyWallLeft = (doc: Pick<HouseDoc, 'walls'>, follower: RoomFollower): boolean => follower.room.some((wall) => Object.hasOwn(doc.walls, wall.id))

/** The house as far as links read it. */
export type Linked = Pick<HouseDoc, 'walls' | 'floors' | 'roofs' | 'columns' | 'railings' | 'followers' | 'levels'>

export type FollowedPart = FloorShape | RoofShape | Column | Railing

const PART_FIELD = { floor: 'floors', roof: 'roofs', column: 'columns', railing: 'railings' } as const satisfies Record<PartKind, keyof Linked>
const SOURCE_FIELD = { wall: 'walls', floor: 'floors', roof: 'roofs' } as const satisfies Record<Exclude<SourceKind, 'room'>, keyof Linked>

/** The collection a follower's parts are kept in. */
export const partRecords = (doc: Linked, kind: PartKind): Record<Id, FollowedPart> => doc[PART_FIELD[kind]] as Record<Id, FollowedPart>

export const partField = (kind: PartKind): (typeof PART_FIELD)[PartKind] => PART_FIELD[kind]

/** The follower's parts, in the order the house keeps them. */
export function partsOf(doc: Linked, follower: Pick<Follower, 'id' | 'pair'>): FollowedPart[] {
  return Object.values(partRecords(doc, PAIRS[follower.pair].makes)).filter((part) => part.follower === follower.id)
}

/**
 * The wall, floor or roof the follower follows, or undefined when the house has none of its kind with that id; a room
 * follower's, the level its room's walls stand on (v49: rooms are never stored, roomLink.ts finds the room).
 */
export function sourceOf(doc: Linked, follower: Pick<Follower, 'source' | 'pair'>): Wall | FloorShape | RoofShape | Level | undefined {
  const kind = PAIRS[follower.pair].source
  if (kind === 'room') return doc.levels.find((level) => level.id === follower.source)
  const records = doc[SOURCE_FIELD[kind]] as Record<Id, Wall | FloorShape | RoofShape>
  return Object.hasOwn(records, follower.source) ? records[follower.source] : undefined
}

/** The follower whose part the source is, when it is one (a chain); walls are never a follower's part. */
function parentOf(doc: Linked, follower: Follower): Id | undefined {
  const source = sourceOf(doc, follower)
  return source && 'follower' in source ? source.follower : undefined
}

/** The followers of a source, in the order the house keeps them (its card's "Followed by", SPEC v48 rule 10). */
export const followersOf = (doc: Pick<HouseDoc, 'followers'>, source: Id): Follower[] => Object.values(doc.followers ?? {}).filter((f) => f.source === source)

/**
 * Whether the follower follows itself (SPEC v48 rule 3): its source is, down the chain, one of its own parts. A Follow
 * press makes new parts, so it never makes one; a file can hold one.
 */
export function followsItself(doc: Linked, follower: Follower): boolean {
  const seen = new Set<Id>()
  let current = parentOf(doc, follower)
  while (current !== undefined && !seen.has(current)) {
    if (current === follower.id) return true
    seen.add(current)
    const above = doc.followers?.[current]
    if (!above) return false
    current = parentOf(doc, above)
  }
  return false
}

/**
 * The pairs whose parts stand where what holds a roof up puts them (roofs/edgeSupports, floors/roundness roofCover), and
 * so read the posts other followers make; their own parts (posts, screens) are nothing's source.
 */
const READS_POSTS: ReadonlySet<Follower['pair']> = new Set(['roof-columns', 'roof-facade'])

/**
 * The followers, each after the one whose part it follows (SPEC v48 rule 2: sources first down a chain), and a roof's
 * posts and screens after every other follower: a wall's or a floor's posts standing on a roof's drawn line hold its
 * edge out, so a roof follower settled before them would read them where they were, and the next commit would move it.
 */
export function chainOrder(doc: Linked): Follower[] {
  const followers = doc.followers ?? {}
  const depth = new Map<Id, number>()
  const depthOf = (follower: Follower, seen: Set<Id>): number => {
    const known = depth.get(follower.id)
    if (known !== undefined) return known
    const parent = parentOf(doc, follower)
    const above = parent !== undefined && followers[parent] && !seen.has(parent) ? depthOf(followers[parent], new Set([...seen, parent])) + 1 : 0
    depth.set(follower.id, above)
    return above
  }
  const all = Object.values(followers)
  all.forEach((f) => depthOf(f, new Set([f.id])))
  // A stable sort: one depth keeps the house's order.
  const last = (f: Follower) => (READS_POSTS.has(f.pair) ? 1 : 0)
  return all
    .map((f, i) => ({ f, i }))
    .sort((a, b) => last(a.f) - last(b.f) || depth.get(a.f.id)! - depth.get(b.f.id)! || a.i - b.i)
    .map(({ f }) => f)
}

/** The parts let go of: each loses `follower` and stays as it is drawn. */
export function letGo(doc: Linked, follower: Pick<Follower, 'id' | 'pair'>): void {
  const records = partRecords(doc, PAIRS[follower.pair].makes)
  for (const part of partsOf(doc, follower)) {
    const free = { ...part }
    delete free.follower
    records[part.id] = free
  }
}

/** Removes a follower's record; its parts let go (`keep`) or go with it. No record left: no `followers` at all. */
export function dropFollower(doc: Linked, id: Id, parts: 'keep' | 'delete'): void {
  const follower = doc.followers?.[id]
  if (!follower) return
  if (parts === 'keep') letGo(doc, follower)
  else {
    const records = partRecords(doc, PAIRS[follower.pair].makes)
    for (const part of partsOf(doc, follower)) delete records[part.id]
  }
  delete doc.followers![id]
  if (Object.keys(doc.followers!).length === 0) delete doc.followers
}

/**
 * v48 (SPEC v48 rules 1 and 3): what no longer holds goes, on load and on every commit. A follower whose source is
 * missing (or of another kind) or that would, down its chain, follow itself is dropped, its parts kept as they are; a
 * part naming a follower the house does not have, or of a kind its pair does not make, loses the name.
 */
export function dropStaleFollowers(doc: Linked): void {
  const followers = doc.followers
  if (followers) {
    // v49 (round 3 Q2): a room's every wall gone, or its level, ends the link; some gone, its part waits at its shape.
    for (const follower of Object.values(followers)) if (!sourceOf(doc, follower) || (isRoomFollower(follower) && !anyWallLeft(doc, follower))) dropFollower(doc, follower.id, 'keep')
    // A cycle: the first of it found goes, which frees the rest.
    for (const follower of Object.values(doc.followers ?? {})) if (followsItself(doc, follower)) dropFollower(doc, follower.id, 'keep')
  }
  for (const kind of ['floor', 'roof', 'column', 'railing'] as const) {
    const records = partRecords(doc, kind)
    for (const part of Object.values(records)) {
      if (part.follower === undefined) continue
      const follower = doc.followers?.[part.follower]
      if (follower && PAIRS[follower.pair].makes === kind) continue
      const free = { ...part }
      delete free.follower
      records[part.id] = free
    }
  }
  if (doc.followers && Object.keys(doc.followers).length === 0) delete doc.followers
}
