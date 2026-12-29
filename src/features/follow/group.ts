// v48 (SPEC v48 rules 6 and 9): followers in a group. A linked part has no move or turn of its own: a group moves
// without it (its source moving moves it). A copy carries a follower only with its source and all its parts; a part
// copied without them is an ordinary copy. Mirrored, a wall follower's side swaps.
import type { Follower, HouseDoc, Id, Selection } from '../../core/types'
import { partsOf, partRecords } from './links'
import { byWall, isRoomFollower, PAIRS, type PartKind, type SourceKind } from './pairs'

const PART_KINDS: readonly PartKind[] = ['floor', 'roof', 'column', 'railing']

export const isPartKind = (kind: string): kind is PartKind => (PART_KINDS as readonly string[]).includes(kind)

/** The follower a selected object is a part of, when it is one. */
export function followerOfSelection(doc: HouseDoc, one: Selection): Follower | undefined {
  if (!isPartKind(one.kind)) return undefined
  const records = partRecords(doc, one.kind)
  const part = Object.hasOwn(records, one.id) ? records[one.id] : undefined
  return part?.follower !== undefined ? doc.followers?.[part.follower] : undefined
}

/**
 * Rule 5: the kind of a selection of two or more that is one follower's parts and nothing else (a row of columns, a
 * run's two halves), whose card is its kind's card; null for any other selection.
 */
export function followerGroup(doc: HouseDoc, selected: readonly Selection[]): PartKind | null {
  if (selected.length < 2 || !doc.followers) return null
  const follower = followerOfSelection(doc, selected[0])
  if (!follower || !selected.every((one) => followerOfSelection(doc, one)?.id === follower.id)) return null
  return PAIRS[follower.pair].makes
}

/** Rule 10: the sources of the followers whose parts are selected, to glow faintly beside them. */
export function followedSources(doc: HouseDoc, selected: readonly Selection[]): Selection[] {
  if (!doc.followers) return []
  const ids = new Set(selected.map((one) => followerOfSelection(doc, one)?.id).filter((id) => id !== undefined))
  return [...ids].flatMap((id): Selection[] => {
    const follower = doc.followers![id]
    // v49: a room glows as its walls.
    if (isRoomFollower(follower)) return [...new Set(follower.room.map((wall) => wall.id))].filter((wall) => Object.hasOwn(doc.walls, wall)).map((wall) => ({ kind: 'wall', id: wall }))
    return [{ kind: PAIRS[follower.pair].source as Exclude<SourceKind, 'room'>, id: follower.source }]
  })
}

/** The selection without the parts of followers: what a move, turn or mirror takes (rule 6). */
export const unfollowed = (doc: HouseDoc, selected: readonly Selection[]): Selection[] => selected.filter((one) => !followerOfSelection(doc, one))

/**
 * v50: whether a part goes where the selection is moved without being in it: what it follows is (a room: its every wall),
 * or is itself such a part.
 */
export function followsAlong(doc: HouseDoc, selected: readonly Selection[]): (part: { follower?: Id } | undefined) => boolean {
  const picked = new Set(selected.map(({ kind, id }) => `${kind}:${id}`))
  const follows = (part: { follower?: Id } | undefined): boolean => {
    const follower = part?.follower === undefined ? undefined : doc.followers?.[part.follower]
    if (!follower) return false
    if (isRoomFollower(follower)) return follower.room.every((wall) => picked.has(`wall:${wall.id}`))
    const kind = PAIRS[follower.pair].source as Exclude<SourceKind, 'room'>
    if (picked.has(`${kind}:${follower.source}`)) return true
    return kind !== 'wall' && follows((kind === 'floor' ? doc.floors : doc.roofs)[follower.source])
  }
  return follows
}

const SOURCE_WORD: Record<SourceKind, string> = { wall: 'wall', floor: 'floor', roof: 'roof', room: 'room' }

/** Why the selection cannot move or turn: it is only followers' parts (rule 6); null when there is something else. */
export function followingNote(doc: HouseDoc, selected: readonly Selection[]): string | null {
  if (selected.length === 0 || unfollowed(doc, selected).length > 0) return null
  const follower = followerOfSelection(doc, selected[0])!
  return `Follows its ${SOURCE_WORD[PAIRS[follower.pair].source]}: Unlink to move it`
}

/** The objects a clip holds, by kind and id, as far as followers read them. */
export interface ClipIds {
  walls: readonly { id: Id }[]
  floors: readonly { id: Id }[]
  roofs: readonly { id: Id }[]
  columns: readonly { id: Id }[]
  railings?: readonly { id: Id }[]
}

const CLIP_FIELD = { wall: 'walls', floor: 'floors', roof: 'roofs', column: 'columns', railing: 'railings' } as const

const inClip = (clip: ClipIds, kind: Exclude<SourceKind, 'room'> | PartKind, id: Id): boolean => (clip[CLIP_FIELD[kind]] ?? []).some((one) => one.id === id)

/** Whether the follower's source is in the clip: a room's every wall (v49, round 3 Q2). */
const sourceInClip = (clip: ClipIds, f: Follower): boolean =>
  isRoomFollower(f) ? f.room.every((wall) => inClip(clip, 'wall', wall.id)) : inClip(clip, PAIRS[f.pair].source as Exclude<SourceKind, 'room'>, f.source)

/** The followers a clip carries (rule 9): those whose source and every part are in it. */
export function clipFollowers(doc: HouseDoc, clip: ClipIds): Follower[] {
  return Object.values(doc.followers ?? {})
    .filter((f) => sourceInClip(clip, f) && partsOf(doc, f).every((part) => inClip(clip, PAIRS[f.pair].makes, part.id)))
    .map((f) => structuredClone(f))
}

/**
 * v49 (round 3 Q2): a copied room follower on the copied walls, every piece each landed as with its side (pieces keep
 * their wall's way, and a mirrored wall is stored reversed, so each face keeps its side), on the level they landed on.
 */
function copiedRoom(next: HouseDoc, original: Extract<Follower, { pair: 'room-roof' | 'room-floor' }>, wallPieces: Map<Id, Id[]>): Pick<typeof original, 'source' | 'room'> | null {
  const room = original.room.flatMap((wall) => (wallPieces.get(wall.id) ?? []).map((id) => ({ id, side: wall.side })))
  if (original.room.some((wall) => !wallPieces.get(wall.id)?.length)) return null
  const landed = room.map((wall) => next.walls[wall.id]).find((wall) => wall !== undefined)
  return landed ? { source: landed.levelId, room: room.sort(byWall) } : null
}

/**
 * The clip's followers placed (rule 9). A paste or duplicate (`fresh`, each object's new id by `kind:id`): each carried
 * follower is copied to name the copies (a wall source by the first piece it landed as), and every other copied part
 * lets go. A move in place keeps every follower. Mirrored, a wall follower keeps its side: a mirrored wall is stored
 * reversed (core/group placeWallShape), so each face keeps its side as its finish does (SPEC v8 Q14).
 */
export function placeFollowers(
  next: HouseDoc,
  clip: ClipIds & { followers?: readonly Follower[] },
  fresh: { ids: Map<string, Id>; wallPieces: Map<Id, Id[]> } | null,
): void {
  if (!fresh) return
  const renamed = new Map<Id, Id>()
  for (const original of clip.followers ?? []) {
    const kind = PAIRS[original.pair].source
    const room = isRoomFollower(original) ? copiedRoom(next, original, fresh.wallPieces) : null
    const source = room ? room.source : kind === 'wall' ? fresh.wallPieces.get(original.source)?.[0] : kind === 'room' ? undefined : fresh.ids.get(`${kind}:${original.source}`)
    if (source === undefined) continue
    const id = crypto.randomUUID()
    renamed.set(original.id, id)
    const copy = { ...structuredClone(original), id, source, ...(room ? { room: room.room } : {}) } as Follower
    next.followers = { ...next.followers, [id]: copy }
  }
  for (const kind of PART_KINDS) {
    const records = partRecords(next, kind)
    for (const original of clip[CLIP_FIELD[kind]] ?? []) {
      const id = fresh.ids.get(`${kind}:${original.id}`)
      const part = id !== undefined && Object.hasOwn(records, id) ? records[id] : undefined
      if (!part?.follower) continue
      const follower = renamed.get(part.follower)
      if (follower) records[id!] = { ...part, follower }
      else {
        const free = { ...part }
        delete free.follower
        records[id!] = free
      }
    }
  }
}

/**
 * Rule 5: a selection taking any part of a follower takes all its parts, as a group (a row of columns, the screens of
 * several free runs). The order is kept: each part's fellows follow it.
 */
export function withFollowerParts(doc: HouseDoc, next: readonly Selection[]): Selection[] {
  if (!doc.followers) return [...next]
  const out: Selection[] = []
  const seen = new Set<string>()
  const push = (one: Selection) => {
    const key = `${one.kind}:${one.id ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(one)
  }
  for (const one of next) {
    push(one)
    const follower = followerOfSelection(doc, one)
    if (follower) for (const part of partsOf(doc, follower)) push({ kind: PAIRS[follower.pair].makes, id: part.id })
  }
  return out
}
