// v57 (SPEC v57 rules 25 and 26): one change given to one thing or to several of its kind: one step to undo, and one message for
// those that cannot take it.
import { fieldOf, recordsOf } from './collections'
import { useHouse } from './store'
import type { HouseDoc, Id, SelectionKind } from './types'
import { useUI } from './ui'

/** One thing, or several of one kind. */
export type Ids = Id | readonly Id[]

/** The kinds with records of their own; a room is none, it is found by a point. */
export type EditKind = Exclude<SelectionKind, 'room' | 'repeat'>
export type Item<K extends EditKind> = HouseDoc[K extends 'furniture' ? 'furniture' : `${K}s`][Id]

export const listOf = (ids: Ids): readonly Id[] => (typeof ids === 'string' ? [ids] : ids)

/** A value as it is given to each, or worked out from each one's own (a step more, say). */
export type Given<T> = T | ((own: T) => T)
export const given = <T extends number | string | boolean>(value: Given<T>, own: T): T => (typeof value === 'function' ? value(own) : value)

/** A record of this kind, or undefined where the house has none (a copy in a repeat). */
export function itemOf<K extends EditKind>(doc: HouseDoc, kind: K, id: Id): Item<K> | undefined {
  const records = recordsOf(doc, kind) as Record<Id, Item<K>>
  return Object.hasOwn(records, id) ? records[id] : undefined
}

/** The reason to give of several (SPEC v57 rule 26): that of the one the number stands on, the last, where it is refused; else the first. */
export const reasonOf = (refused: ReadonlyMap<Id, string>, ids: readonly Id[]): string | undefined => refused.get(ids[ids.length - 1]) ?? [...refused.values()][0]

/** One line for all that stay as they were (SPEC v57 rule 26). Where they have different reasons, `why` is the one to give. */
export const refusedText = (refused: readonly string[], asked: number, why = refused[0]): string =>
  asked === 1 ? why : `${refused.length} of ${asked} ${refused.length === 1 ? 'stays as it was' : 'stay as they were'}: ${why}`

/**
 * Changes each as `edit` says: it gives the thing as it would be, or why that cannot be. Each is asked of the house as those
 * before it left it, so that no two are allowed what only one has room for. All in one commit, none when nothing changes; what
 * is refused stays as it was, and one toast says why. `also` is done in the same commit. Gives back those that changed.
 */
export function editEach<K extends EditKind>(label: string, kind: K, ids: Ids, edit: (item: Item<K>, doc: HouseDoc) => Item<K> | string, also?: (draft: HouseDoc) => void): Item<K>[] {
  const all = listOf(ids)
  const { doc, commit } = useHouse.getState()
  const field = fieldOf(kind)
  let now = doc
  const changed: Item<K>[] = []
  const refused = new Map<Id, string>()
  for (const id of all) {
    const item = itemOf(now, kind, id)
    if (!item) continue
    const next = edit(item, now)
    if (typeof next === 'string') refused.set(id, next)
    else if (JSON.stringify(next) !== JSON.stringify(item)) {
      changed.push(next)
      if (all.length > 1) now = { ...now, [field]: { ...now[field], [id]: next } }
    }
  }
  if (changed.length > 0)
    commit(label, (draft) => {
      const records = recordsOf(draft, kind) as Record<Id, Item<K>>
      for (const next of changed) records[next.id] = next
      also?.(draft)
    })
  if (refused.size > 0) useUI.getState().toast(refusedText([...refused.values()], all.length, reasonOf(refused, all)))
  return changed
}

/** The thing with these of its fields changed; one that is undefined is left out. */
export function patched<T extends object>(own: T, patch: Partial<T>): T {
  const next = { ...own, ...patch }
  for (const field of Object.keys(patch) as (keyof T)[]) if (patch[field] === undefined) delete next[field]
  return next
}

/** What several say of one thing: the last one's, and whether they say different ones. */
export interface Shared<T> {
  value: T
  mixed: boolean
}
export function shared<I, T>(items: readonly I[], read: (item: I) => T): Shared<T> {
  const values = items.map(read)
  const value = values[values.length - 1]
  const text = JSON.stringify(value)
  return { value, mixed: values.some((one) => JSON.stringify(one) !== text) }
}
