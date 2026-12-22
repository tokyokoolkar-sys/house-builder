// The flags of hidden and locked objects (SPEC v14 rule 2), read from a house alone: no store, no view. The store keeps
// a locked object through Clear the lot and re-checks the selection, so this file must load without the store (it
// is imported by store.ts). What the screen does with them is in visibility.ts.
import { carrierOf } from './carrier'
import type { FreeShape, HouseDoc, Id, Opening, Repeat, Selection } from './types'
import { virtualOf } from './virtual'

/** The kinds that can be hidden or locked, besides repeats; the same names as a repeat's members. */
export type VisKind = 'wall' | 'opening' | 'floor' | 'void' | 'roof' | 'column' | 'stair' | 'shape' | 'railing' | 'furniture' // v18: furniture
export type Flag = 'hidden' | 'locked'
export interface Flagged {
  id: Id
  hidden?: true
  locked?: true
}

/** Every kind, in the order the list sorts them by. */
export const KINDS: VisKind[] = ['wall', 'opening', 'floor', 'void', 'roof', 'column', 'stair', 'shape', 'railing', 'furniture']

const FIELD: Record<VisKind, 'walls' | 'openings' | 'floors' | 'voids' | 'roofs' | 'columns' | 'stairs' | 'shapes' | 'railings' | 'furniture'> = {
  wall: 'walls',
  opening: 'openings',
  floor: 'floors',
  void: 'voids',
  roof: 'roofs',
  column: 'columns',
  stair: 'stairs',
  shape: 'shapes',
  railing: 'railings',
  furniture: 'furniture',
}

/** The stored objects of a kind. */
export const things = (doc: HouseDoc, kind: VisKind): Record<Id, Flagged> => doc[FIELD[kind]] as Record<Id, Flagged>

/** The stored objects of a kind, or the repeats: where a flag is set. */
export const bucket = (doc: HouseDoc, kind: VisKind | 'repeat'): Record<Id, Flagged> =>
  (kind === 'repeat' ? doc.repeats : things(doc, kind)) as Record<Id, Flagged>

/** Each repeat's members by `kind:id`, found once per repeats record. */
const memberships = new WeakMap<HouseDoc['repeats'], Map<string, Repeat>>()

/** The repeat a stored object is a member of, if any. */
export function repeatOf(doc: HouseDoc, kind: VisKind, id: Id): Repeat | undefined {
  let members = memberships.get(doc.repeats)
  if (!members) {
    members = new Map()
    for (const repeat of Object.values(doc.repeats)) for (const member of repeat.members) members.set(member.kind + ':' + member.id, repeat)
    memberships.set(doc.repeats, members)
  }
  return members.get(kind + ':' + id)
}

/** The level a stored object is on; an opening is on its wall's level. */
export function levelOf(doc: HouseDoc, kind: VisKind, thing: Flagged): Id | undefined {
  if (kind === 'opening') {
    const wall = (thing as Opening).wallId
    return Object.hasOwn(doc.walls, wall) ? doc.walls[wall].levelId : undefined
  }
  return (thing as { levelId?: Id }).levelId
}

function flaggedBy(doc: HouseDoc, kind: VisKind, thing: Flagged, flag: Flag): boolean {
  // A repeat's copy answers as its member, and its repeat.
  const copy = virtualOf(thing.id)
  if (copy) {
    if (doc.repeats[copy.repeatId]?.[flag]) return true
    const member = Object.hasOwn(things(doc, kind), copy.memberId) ? things(doc, kind)[copy.memberId] : undefined
    if (member) return flaggedBy(doc, kind, member, flag)
  }
  if (thing[flag] === true) return true
  if (!copy && repeatOf(doc, kind, thing.id)?.[flag]) return true
  const on = standsOn(doc, kind, thing)
  return on ? flaggedBy(doc, on.kind, on.thing, flag) : false
}

/** What an opening or a shape follows: its wall, v50: or the floor or roof it belongs to; null for anything else. */
function standsOn(doc: HouseDoc, kind: VisKind, thing: Flagged): { kind: VisKind; thing: Flagged } | null {
  const on = kind === 'opening' ? ({ kind: 'wall', id: (thing as Opening).wallId } as const) : kind === 'shape' ? carrierOf(thing as FreeShape) : null
  return on && Object.hasOwn(things(doc, on.kind), on.id) ? { kind: on.kind, thing: things(doc, on.kind)[on.id] } : null
}

/** Whether this object is not drawn: hidden itself, or through its repeat, its member (a copy) or what it is on. */
export const isHidden = (doc: HouseDoc, kind: VisKind, thing: Flagged): boolean => flaggedBy(doc, kind, thing, 'hidden')

/** Whether this object can never be selected: locked itself, or through its repeat, its member or what it is on. */
export const isLocked = (doc: HouseDoc, kind: VisKind, thing: Flagged): boolean => flaggedBy(doc, kind, thing, 'locked')

/** Whether a selection names something with the flag: a repeat by its own, anything else as isHidden / isLocked. Copies answer as their member. */
export function selectionFlag(doc: HouseDoc, one: Selection, flag: Flag): boolean {
  if (one.kind === 'room') return false
  if (one.kind === 'repeat') return doc.repeats[one.id]?.[flag] === true
  if (Object.hasOwn(things(doc, one.kind), one.id)) return flaggedBy(doc, one.kind, things(doc, one.kind)[one.id], flag)
  // Column and shape copies are drawn instanced, so they are not stored under their own ids: they answer as their member.
  const copy = virtualOf(one.id)
  if (!copy) return false
  if (doc.repeats[copy.repeatId]?.[flag]) return true
  const member = things(doc, one.kind)[copy.memberId]
  return member ? flaggedBy(doc, one.kind, member, flag) : false
}

/** Whether a selection names a locked object, read from the house given. */
export const lockedIn = (doc: HouseDoc, one: Selection): boolean => selectionFlag(doc, one, 'locked')

/** Whether a selection can be selected at all (SPEC v14 rules 2 and 14): neither locked nor hidden. */
export const selectableIn = (doc: HouseDoc, one: Selection): boolean => !selectionFlag(doc, one, 'locked') && !selectionFlag(doc, one, 'hidden')

/** The message for a change that would move, split, join or remove a locked wall (SPEC v14 rule 14). */
export const LOCKED = 'Locked'

/** Whether a change moved, split, joined or removed a wall that was locked in the house before. */
export function lockedWallChanged(before: HouseDoc, after: HouseDoc): boolean {
  return Object.values(before.walls).some((wall) => isLocked(before, 'wall', wall) && JSON.stringify(after.walls[wall.id]) !== JSON.stringify(wall))
}

/** How many objects a house holds, levels included: Clear the lot takes away whatever makes this differ. */
export function objectCount(doc: HouseDoc): number {
  const records = [doc.walls, doc.openings, doc.floors, doc.roofs, doc.columns, doc.stairs, doc.voids, doc.rooms, doc.shapes, doc.repeats, doc.railings, doc.furniture]
  return doc.levels.length + records.reduce((n, items) => n + Object.keys(items).length, 0)
}

/**
 * What Clear the lot keeps (SPEC v14 rule 4): every locked object, the wall a locked opening stands in, and the
 * levels up to the highest level holding a kept object (a level stands on the one below). `empty` is the house the
 * kept things are put into. Null when nothing is locked.
 */
export function lockedLot(doc: HouseDoc, empty: HouseDoc): HouseDoc | null {
  const kept: [VisKind, Flagged][] = []
  for (const kind of KINDS) for (const thing of Object.values(things(doc, kind))) if (isLocked(doc, kind, thing)) kept.push([kind, thing])
  if (kept.length === 0) return null
  // An opening's wall stands under it, so it stays even when the wall is not locked itself; so does what a shape is on.
  for (const [kind, thing] of [...kept]) {
    const on = standsOn(doc, kind, thing)
    if (on && !kept.some(([k, t]) => k === on.kind && t.id === on.thing.id)) kept.push([on.kind, on.thing])
  }
  const next = empty
  for (const [kind, thing] of kept) bucket(next, kind)[thing.id] = structuredClone(thing)
  for (const repeat of Object.values(doc.repeats)) {
    const members = repeat.members.filter((member) => things(next, member.kind)[member.id] !== undefined)
    if (members.length > 0) next.repeats[repeat.id] = { ...structuredClone(repeat), members }
  }
  const indexes = kept.flatMap(([kind, thing]) => {
    const index = doc.levels.findIndex((level) => level.id === levelOf(doc, kind, thing))
    return index < 0 ? [] : [index]
  })
  next.levels = structuredClone(doc.levels.slice(0, Math.max(0, ...indexes) + 1))
  return next
}
