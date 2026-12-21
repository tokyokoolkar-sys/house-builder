// v48 (SPEC v48 rules 2, 3, 8, 13): followers kept in step with their sources in the commit, in the same undo step as the
// change: run before linked railings settle (railingFollow), so a railing on a follower follows its new shape.
import { COLUMN_WIDTH_DEFAULT, ROOF_PITCH_DEFAULT, ROOF_SLAB_DEFAULT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Column, FloorShape, Follower, HouseDoc, Id, Railing, RoofShape } from '../../core/types'
import { screenFacade } from '../railings/screen/screenFace'
import { derive, type Made } from './derive'
import { chainOrder, dropFollower, dropStaleFollowers, partField, partRecords, partsOf, type FollowedPart } from './links'
import { PAIRS, type PartKind } from './pairs'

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

/** JSON with every object's keys in order, so two records with the same fields in another order read the same. */
function sorted(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  )
}

/** The same fields and values in any order: such a part is kept as it is, so an edit that moves nothing changes nothing. */
const same = (a: unknown, b: unknown): boolean => sorted(a) === sorted(b)

/** One follower's parts made as its source has them: reused in order, new ones like the first, the rest removed. */
function settleOne(draft: HouseDoc, follower: Follower): boolean {
  const made: Made = derive(draft, follower)
  const kind = PAIRS[follower.pair].makes
  const records = partRecords(draft, kind)
  const had = partsOf(draft, follower)
  let changed = false
  made.parts.forEach((shape, i) => {
    const old = had[i]
    const id = old?.id ?? crypto.randomUUID()
    const template = old ?? had[0] ?? seedPart(kind, id, follower.id, shape.levelId)
    const next = shaped(kind, template, shape, id, follower.id)
    if (old && same(old, next)) return
    records[id] = next
    changed = true
  })
  for (const part of had.slice(made.parts.length)) {
    delete records[part.id]
    changed = true
  }
  return changed
}

/**
 * v48 (SPEC v48 rules 2, 3 and 8): every follower's parts worked out again from its source, sources first down a chain.
 * Against the house before the change: a follower whose part was deleted goes, with all its parts. Then what no longer
 * holds is dropped (a source gone: its parts stay as they are). A house with no followers, before or after, is left
 * untouched.
 */
export function settleFollowers(before: HouseDoc | null, draft: HouseDoc): void {
  if (!draft.followers && !before?.followers) return
  if (before?.followers && draft.followers) {
    for (const follower of Object.values(before.followers)) {
      if (!draft.followers?.[follower.id]) continue
      const records = partRecords(draft, PAIRS[follower.pair].makes)
      if (partsOf(before, follower).some((part) => !Object.hasOwn(records, part.id))) dropFollower(draft, follower.id, 'delete')
    }
  }
  dropStaleFollowers(draft)
  for (const follower of chainOrder(draft)) {
    if (!settleOne(draft, follower)) continue
    // Fresh records, so a reading kept by house and collection (floors/roundness.ts, blend.ts) is not read again for
    // the next follower down the chain.
    const field = partField(PAIRS[follower.pair].makes)
    Object.assign(draft, { [field]: { ...draft[field] } })
  }
}
