// v57 (letting go in time): what stands for some of the lists of a house, by what they say. After a change of a tree every list is made
// anew (core/untouched.ts), and all that is worked out for the walls and floors by house was worked out again, though each says what it said.
import { isPublishedList, restOf } from './untouched'
import type { HouseDoc } from './types'

type List = keyof HouseDoc

const texts = new WeakMap<object, string>()

/** What a list of a published house says; read once, as nothing writes to it. */
function textOf(list: object): string {
  let text = texts.get(list)
  if (text === undefined) texts.set(list, (text = JSON.stringify(list)))
  return text
}

/** How many answers are held: those of the houses before and after a change, and some steps to undo. */
const KEPT = 8
const kept = new Map<string, object>()

/**
 * One object for all the houses in which these lists say the same, word for word, and `more` is the same: what reads nothing else of
 * a house is kept by it. A working copy may change between two reads, so it stands for itself (restOf).
 */
export function byLists(doc: HouseDoc, lists: readonly List[], more = ''): object {
  const read = lists.map((name) => doc[name])
  if (!read.every((list) => typeof list === 'object' && isPublishedList(list))) return restOf(doc)
  const key = JSON.stringify([lists, more]) + read.map((list) => textOf(list as object)).join()
  const one = kept.get(key) ?? {}
  kept.delete(key)
  kept.set(key, one)
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
  return one
}
