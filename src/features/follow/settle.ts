// v48 (SPEC v48 rules 2, 3, 8, 13): followers kept in step with their sources in the commit, in the same undo step as the
// change: run before linked railings settle (railingFollow), so a railing on a follower follows its new shape.
import { COLUMN_WIDTH_DEFAULT, ROOF_PITCH_DEFAULT, ROOF_SLAB_DEFAULT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Column, FloorShape, Follower, HouseDoc, Id, Railing, RoofShape, RoofStyle, Wall } from '../../core/types'
import { distance } from '../../core/geometry'
import { screenFacade } from '../railings/screen/screenFace'
import { carryParapets, roofTopOnLevel } from '../../core/parapets'
import { withFittingDormers } from '../roofs/dormers'
import { restyled } from '../roofs/restyle'
import { roofFacesOf } from '../roofs/roofEdges'
import { arcLength, closestAlong, pointAt, tangentAt } from '../walls/arc'
import { opposite } from '../walls/thickness'
import { derive, type Derived } from './derive'
import { chainOrder, dropFollower, dropStaleFollowers, partField, partRecords, partsOf, type FollowedPart } from './links'
import { PAIRS, type PartKind } from './pairs'
import { isRoomFollower, repointRooms, sameWalls } from './roomLink'
import type { WallEnds } from './wallRun'

/**
 * The fields a pair decides of each kind, besides those its parts carry: cleared before a part takes its new shape, so
 * one the pair leaves out is absent (a follower has no Smooth points, Smooth blend or Roundness of its own while linked,
 * rule 20, and a screen no link to an edge of its own).
 */
const DECIDED: Readonly<Record<PartKind, readonly string[]>> = {
  floor: ['levelId', 'nodes', 'bulges', 'height', 'smooth', 'smoothBlend', 'roundness'],
  roof: ['levelId', 'nodes', 'bulges', 'overhangs', 'smooth', 'smoothBlend', 'roundness', 'highEdge'],
  column: ['levelId', 'at', 'height', 'base'],
  railing: ['levelId', 'nodes', 'height', 'kind', 'base', 'along'],
}

/** A new part of a follower when it has none to copy: its tool's defaults (a Follow press seeds one with the tool's own). */
export function seedPart(kind: PartKind, id: Id, follower: Id, levelId: Id): FollowedPart {
  switch (kind) {
    case 'floor':
      return { id, levelId, nodes: [], finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: DEFAULT_FINISH.wall(), follower } satisfies FloorShape
    case 'roof':
      return {
        id,
        levelId,
        nodes: [],
        bulges: [],
        style: 'flat',
        pitchDeg: ROOF_PITCH_DEFAULT,
        pitchDegB: ROOF_PITCH_DEFAULT,
        ridgeAlongFirstEdge: true,
        overhangs: [],
        baseOffset: 0,
        slabThickness: ROOF_SLAB_DEFAULT,
        slopes: DEFAULT_FINISH.slopes(true),
        ends: DEFAULT_FINISH.ends(true),
        follower,
      } satisfies RoofShape
    case 'column':
      return { id, levelId, at: { x: 0, z: 0 }, section: 'square', width: COLUMN_WIDTH_DEFAULT, height: 2.4, finish: DEFAULT_FINISH.steel(), follower } satisfies Column
    case 'railing':
      // v36 (SPEC v36 rule 14): a new screen carries the Slats pattern (SPEC v48 rule 19).
      return { id, levelId, nodes: [], kind: 'screen', height: 2.4, finish: DEFAULT_FINISH.steel(), facade: screenFacade(), follower } satisfies Railing
  }
}

/** The part with the pair's fields set from `made` and every other field its own. */
function shaped(kind: PartKind, part: FollowedPart, made: object, id: Id, follower: Id): FollowedPart {
  const next: Record<string, unknown> = { ...part }
  for (const key of DECIDED[kind]) delete next[key]
  for (const [key, value] of Object.entries(made)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  next.id = id
  next.follower = follower
  return next as unknown as FollowedPart
}

/** An object's keys that hold a value (a key holding undefined is no field, as a save leaves it out). */
const held = (value: Record<string, unknown>): string[] => Object.keys(value).filter((key) => value[key] !== undefined)

/**
 * The same fields and values in any order: such a part is kept as it is, so an edit that moves nothing changes nothing.
 * Compared field by field (no JSON), as the settle runs in every commit (rule 21's budget).
 */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, i) => same(item, b[i]))
  }
  const one = a as Record<string, unknown>
  const two = b as Record<string, unknown>
  const keys = held(one)
  return keys.length === held(two).length && keys.every((key) => same(one[key], two[key]))
}

/** A roof part taking another style (a canopy going Shed) changes it as the roof card does: its default finishes with it. */
function restyledFor(kind: PartKind, part: FollowedPart, made: object): FollowedPart {
  if (kind !== 'roof' || !('style' in made) || !made.style) return part
  const roof = part as RoofShape
  return made.style === roof.style ? part : restyled(roof, made.style as RoofStyle)
}

/**
 * A roof part reshaped as a roof's own edit leaves it (roofs/edit commitRoof): its dormers that no longer have a face to
 * stand on gone (SPEC v17 rule 12), on the faces of the walls under it as drawn; how many, for the commit's toast (v49).
 */
const asRoofEdit = (draft: HouseDoc, roof: RoofShape) => withFittingDormers(roof, roofFacesOf(draft, roof))

/** What a settle did besides the parts: the dormers it took off roofs that follow, as a roof edit takes them (v49). */
export interface Settled {
  removedDormers: number
}

/** A new part like the follower's first: its finishes and settings, but not its dormers, which stand on that roof (v49). */
function likeFirst(kind: PartKind, first: FollowedPart): FollowedPart {
  if (kind !== 'roof' || !(first as RoofShape).dormers) return first
  const copy = { ...(first as RoofShape) }
  delete copy.dormers
  return copy
}

/** One follower's parts made as its source has them: reused in order, new ones like the first, the rest removed. */
function settleOne(draft: HouseDoc, follower: Follower, ends: WallEnds, settled: Settled, before: HouseDoc | null): boolean {
  // The house before the commit tells a room follower which walls its part's edges stood on (follow/roomLink numbered).
  const made: Derived = derive(draft, follower, ends, before)
  // v49 (round 2 Q1): a room follower whose room is open waits at its last shape.
  if (made.hold) return false
  // The room's walls as found, kept by the link for the next commit (a split's new piece, the side a join turned).
  if (made.room && isRoomFollower(follower) && !sameWalls(made.room, follower.room)) draft.followers![follower.id] = { ...follower, room: made.room }
  const kind = PAIRS[follower.pair].makes
  const records = partRecords(draft, kind)
  const had = partsOf(draft, follower)
  let changed = false
  made.parts.forEach((shape, i) => {
    const old = had[i]
    const id = old?.id ?? crypto.randomUUID()
    const template = restyledFor(kind, old ?? (had[0] ? likeFirst(kind, had[0]) : seedPart(kind, id, follower.id, shape.levelId)), shape)
    const fitted = kind === 'roof' ? asRoofEdit(draft, shaped(kind, template, shape, id, follower.id) as RoofShape) : null
    const next = fitted ? fitted.roof : shaped(kind, template, shape, id, follower.id)
    if (old && same(old, next)) return
    settled.removedDormers += fitted?.removed ?? 0
    const top = kind === 'roof' && old ? roofTopOnLevel(draft, old as RoofShape) : undefined
    records[id] = next
    // As a roof's own edit carries them (roofs/edit commitRoof, SPEC v20 rule 2): its parapets go with its top.
    if (top !== undefined) carryParapets(draft, id, top, old as RoofShape)
    changed = true
  })
  for (const part of had.slice(made.parts.length)) {
    delete records[part.id]
    changed = true
  }
  return changed
}

/** What each part of a follower keeps for itself (rule 11): lock and hide; its id and link besides. */
const PER_PART: ReadonlySet<string> = new Set(['id', 'follower', 'hidden', 'locked'])

/**
 * Rule 20: a follower's parts share what is their own (finish, section, pattern): a field this edit changed on one of
 * them is changed on all, so a card's edit of the part it shows reaches the row or the halves it belongs to. Not on a
 * locked part: a lock stops the user's own edits (rule 11).
 */
function shareEdits(before: HouseDoc, draft: HouseDoc, follower: Follower): void {
  const kind = PAIRS[follower.pair].makes
  const parts = partsOf(draft, follower)
  if (parts.length < 2) return
  const old = partRecords(before, kind)
  const decided = new Set(DECIDED[kind])
  const changes = new Map<string, unknown>()
  for (const part of parts) {
    const was = Object.hasOwn(old, part.id) ? (old[part.id] as unknown as Record<string, unknown>) : undefined
    if (!was || was.follower !== follower.id) continue
    const now = part as unknown as Record<string, unknown>
    for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if (PER_PART.has(key) || decided.has(key) || same(was[key], now[key])) continue
      changes.set(key, now[key])
    }
  }
  if (changes.size === 0) return
  const records = partRecords(draft, kind)
  for (const part of parts) {
    // A locked part takes none of the user's own edits (rule 11); the link alone still moves it.
    if (part.locked) continue
    const next: Record<string, unknown> = { ...part }
    for (const [key, value] of changes) {
      if (value === undefined) delete next[key]
      else next[key] = structuredClone(value)
    }
    if (!same(next, part)) records[part.id] = next as unknown as FollowedPart
  }
}

/**
 * Rule 16: a wall follower keeps its face through a split, a join and a redraw. A source wall gone from the draft whose
 * line is still drawn (joined into the wall beside it, or redrawn as pieces) gives way to the wall now running through
 * its middle; a wall a join turned end for end (it keeps the first wall's id, maybe reversed, and is longer) keeps the
 * face by swapping the side. A wall moved elsewhere is left alone, and so is one a group turned or mirrored onto its
 * own line (as long as it was): its faces went round with it.
 */
function repointWalls(before: HouseDoc, draft: HouseDoc): void {
  for (const follower of Object.values(draft.followers ?? {})) {
    if (!('side' in follower)) continue
    const old = Object.hasOwn(before.walls, follower.source) ? before.walls[follower.source] : undefined
    if (!old) continue
    const middle = pointAt(old, arcLength(old) / 2)
    const through = (w: Wall) => w.levelId === old.levelId && distance(pointAt(w, closestAlong(w, middle)), middle) < 1e-5
    const same = Object.hasOwn(draft.walls, follower.source) ? draft.walls[follower.source] : undefined
    const heir = same ? (through(same) ? same : undefined) : Object.values(draft.walls).find(through)
    if (!heir) continue
    const was = tangentAt(old, arcLength(old) / 2)
    const now = tangentAt(heir, closestAlong(heir, middle))
    const turned = was.x * now.x + was.z * now.z < 0
    const rigid = Math.abs(arcLength(heir) - arcLength(old)) < 1e-6
    if (heir.id === follower.source && (!turned || rigid)) continue
    draft.followers![follower.id] = { ...follower, source: heir.id, side: turned ? opposite(follower.side) : follower.side }
  }
}

/**
 * v48 (SPEC v48 rules 2, 3 and 8): every follower's parts worked out again from its source, sources first down a chain.
 * Against the house before the change: a follower whose part was deleted goes, with all its parts. Then what no longer
 * holds is dropped (a source gone: its parts stay as they are). A house with no followers, before or after, is left
 * untouched.
 */
export function settleFollowers(before: HouseDoc | null, draft: HouseDoc): Settled {
  const settled: Settled = { removedDormers: 0 }
  if (!draft.followers && !before?.followers) return settled
  if (before && draft.followers) {
    repointWalls(before, draft)
    repointRooms(before, draft)
  }
  if (before?.followers && draft.followers) {
    for (const follower of Object.values(before.followers)) {
      if (!draft.followers?.[follower.id]) continue
      const records = partRecords(draft, PAIRS[follower.pair].makes)
      if (partsOf(before, follower).some((part) => !Object.hasOwn(records, part.id))) dropFollower(draft, follower.id, 'delete')
    }
  }
  dropStaleFollowers(draft)
  // The walls stay as they are while followers settle: their ends are read once for every run.
  const ends: WallEnds = new Map()
  for (const follower of chainOrder(draft)) {
    if (before) shareEdits(before, draft, follower)
    if (!settleOne(draft, follower, ends, settled, before)) continue
    // Fresh records, so a reading kept by house and collection (floors/roundness.ts, blend.ts) is not read again for
    // the next follower down the chain.
    const field = partField(PAIRS[follower.pair].makes)
    Object.assign(draft, { [field]: { ...draft[field] } })
  }
  return settled
}
