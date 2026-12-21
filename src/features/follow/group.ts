// v48 (SPEC v48 rules 6 and 9): followers in a group. A linked part has no move or turn of its own: a group moves
// without it (its source moving moves it). A copy carries a follower only with its source and all its parts; a part
// copied without them is an ordinary copy. Mirrored, a wall follower's side swaps.
import type { Follower, HouseDoc, Id, Selection } from '../../core/types'
import { opposite } from '../walls/thickness'
import { partsOf, partRecords } from './links'
import { PAIRS, type PartKind, type SourceKind } from './pairs'

const PART_KINDS: readonly PartKind[] = ['floor', 'roof', 'column', 'railing']

/** The follower a selected object is a part of, when it is one. */
export function followerOfSelection(doc: HouseDoc, one: Selection): Follower | undefined {
  if (!(PART_KINDS as readonly string[]).includes(one.kind)) return undefined
  const records = partRecords(doc, one.kind as PartKind)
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
  return [...ids].map((id) => {
    const follower = doc.followers![id]
    return { kind: PAIRS[follower.pair].source, id: follower.source }
  })
}

/** The selection without the parts of followers: what a move, turn or mirror takes (rule 6). */
export const unfollowed = (doc: HouseDoc, selected: readonly Selection[]): Selection[] => selected.filter((one) => !followerOfSelection(doc, one))

const SOURCE_WORD: Record<SourceKind, string> = { wall: 'wall', floor: 'floor', roof: 'roof' }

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

const inClip = (clip: ClipIds, kind: SourceKind | PartKind, id: Id): boolean => (clip[CLIP_FIELD[kind]] ?? []).some((one) => one.id === id)

/** The followers a clip carries (rule 9): those whose source and every part are in it. */
export function clipFollowers(doc: HouseDoc, clip: ClipIds): Follower[] {
  return Object.values(doc.followers ?? {})
    .filter((f) => inClip(clip, PAIRS[f.pair].source, f.source) && partsOf(doc, f).every((part) => inClip(clip, PAIRS[f.pair].makes, part.id)))
    .map((f) => structuredClone(f))
}

/** A follower turned over with its source: a wall follower's side swaps, so it stays on the face it was on. */
const mirrored = (follower: Follower): Follower => ('side' in follower ? { ...follower, side: opposite(follower.side) } : follower)

/**
 * The clip's followers placed (rule 9). A paste or duplicate (`fresh`, each object's new id by `kind:id`): each carried
 * follower is copied to name the copies (a wall source by the first piece it landed as), and every other copied part
 * lets go. A move in place keeps every follower; mirrored, those of a wall in the clip swap sides.
 */
export function placeFollowers(
  next: HouseDoc,
  clip: ClipIds & { followers?: readonly Follower[] },
  mirror: boolean,
  fresh: { ids: Map<string, Id>; wallPieces: Map<Id, Id[]> } | null,
): void {
  if (!fresh) {
    if (!mirror || !next.followers) return
    for (const follower of Object.values(next.followers)) {
      if (PAIRS[follower.pair].source === 'wall' && clip.walls.some((w) => w.id === follower.source)) next.followers[follower.id] = mirrored(follower)
    }
    return
  }
  const renamed = new Map<Id, Id>()
  for (const original of clip.followers ?? []) {
    const kind = PAIRS[original.pair].source
    const source = kind === 'wall' ? fresh.wallPieces.get(original.source)?.[0] : fresh.ids.get(`${kind}:${original.source}`)
    if (source === undefined) continue
    const id = crypto.randomUUID()
    renamed.set(original.id, id)
    const copy = { ...structuredClone(original), id, source }
    next.followers = { ...next.followers, [id]: mirror ? mirrored(copy) : copy }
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
