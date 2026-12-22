// Who belongs to which repeat (SPEC v12 rules 2–4). Pure; no import of the save, which the store would then load in a ring.
import { carrierOf } from '../../core/carrier'
import type { HouseDoc, Id, Repeat, RepeatMember, Selection } from '../../core/types'
import { virtualOf } from '../../core/virtual'
import { expandJoins } from '../shapes/join/joins'
import { recordsOf } from '../../core/collections'

const lookups = new WeakMap<HouseDoc, Map<string, Id>>()

/** "kind:id" → the repeat holding it: its members, the openings and attached shapes its walls carry, v50: and the shapes on its floors and roofs. */
function lookup(doc: HouseDoc): Map<string, Id> {
  let found = lookups.get(doc)
  if (found) return found
  found = new Map()
  for (const repeat of Object.values(doc.repeats)) for (const { kind, id } of repeat.members) found.set(`${kind}:${id}`, repeat.id)
  if (found.size) {
    for (const o of Object.values(doc.openings)) {
      const by = found.get(`wall:${o.wallId}`)
      if (by) found.set(`opening:${o.id}`, by)
    }
    for (const s of Object.values(doc.shapes)) {
      const on = carrierOf(s)
      const by = on && found.get(`${on.kind}:${on.id}`)
      if (by) found.set(`shape:${s.id}`, by)
    }
  }
  lookups.set(doc, found)
  return found
}

/** The repeat a stored object belongs to (as a member, or carried by one), or one a copy's id names; null for none. */
export function repeatOf(doc: HouseDoc, { kind, id }: Pick<Selection, 'kind' | 'id'>): Id | null {
  if (kind === 'repeat' || kind === 'room') return null
  const copy = virtualOf(id)
  if (copy) return Object.hasOwn(doc.repeats, copy.repeatId) ? copy.repeatId : null
  if (Object.keys(doc.repeats).length === 0) return null
  return lookup(doc).get(`${kind}:${id}`) ?? null
}

/** Whether a selection names a repeat's member or copy, or the repeat itself. */
export const inRepeat = (doc: HouseDoc, one: Selection, repeatId: Id): boolean =>
  one.kind === 'repeat' ? one.id === repeatId : repeatOf(doc, one) === repeatId

/** The members as selections, as "Edit original" selects them. */
export const memberSelections = (repeat: Repeat): Selection[] => repeat.members.map(({ kind, id }) => ({ kind, id }))

/** The repeat whose members (and nothing else) are selected: "Edit original" is on for it. */
function editedRepeat(doc: HouseDoc, current: readonly Selection[]): Id | null {
  if (current.length === 0) return null
  const first = repeatOf(doc, current[0])
  if (!first || virtualOf(current[0].id)) return null
  return current.every((one) => !virtualOf(one.id) && repeatOf(doc, one) === first) ? first : null
}

/**
 * What a selection becomes (SPEC v12 rule 3): a copy or a member picks its repeat, once. While the members of a repeat
 * are being edited ("Edit original"), its members are picked as themselves. The same list back when nothing changes.
 */
export function liftSelection(doc: HouseDoc, picked: Selection[], current: readonly Selection[]): Selection[] {
  // v16 rule 17: a joined shape picks all its members, as a group selection does.
  const next = expandJoins(doc, picked)
  if (Object.keys(doc.repeats).length === 0) return next.length === picked.length ? picked : next
  const edited = editedRepeat(doc, current)
  const out: Selection[] = []
  const seen = new Set<Id>()
  let changed = false
  for (const one of next) {
    let target = one
    const repeatId = repeatOf(doc, one)
    if (repeatId && (virtualOf(one.id) || repeatId !== edited)) target = { kind: 'repeat', id: repeatId }
    if (target.kind === 'repeat') {
      if (seen.has(target.id)) {
        changed = true
        continue
      }
      seen.add(target.id)
    }
    changed ||= target !== one
    out.push(target)
  }
  return changed ? out : next.length === picked.length ? picked : next
}

/** A repeat whose members are all doors or windows steps along their walls. */
export const isOpeningRepeat = (repeat: Pick<Repeat, 'members'>): boolean => repeat.members.every((m) => m.kind === 'opening')

/**
 * What can be stacked up: shapes (their lift) and, v13 (SPEC rule 14), walls and columns (their bottom). Floors, roofs,
 * stairs, voids and lone openings keep their level's floor.
 */
export const canGoUp = (repeat: Pick<Repeat, 'members'>): boolean =>
  // v18: furniture goes up by its base (a stack of wall cabinets).
  repeat.members.every((m) => m.kind === 'shape' || m.kind === 'wall' || m.kind === 'column' || m.kind === 'furniture')

const has = (doc: HouseDoc, { kind, id }: RepeatMember) => Object.hasOwn(recordsOf(doc, kind), id)

/** Leaves out members that are gone; a repeat left with none goes (SPEC v12 rule 4). Changes `draft` in place. */
export function dropMissingMembers(draft: HouseDoc): void {
  for (const repeat of Object.values(draft.repeats)) {
    const kept = repeat.members.filter((member) => has(draft, member))
    if (kept.length === 0) delete draft.repeats[repeat.id]
    else if (kept.length !== repeat.members.length) repeat.members = kept
  }
}
