// v55: what a change of stairs or railings leaves as it was keeps its objects. Walls, floors, rooms and openings are worked out
// and drawn by object, so they need not be again when only a stair changed its colour.
import type { HouseDoc, Id } from './types'

type List = keyof HouseDoc

/**
 * The lists that may change while the others keep their objects. Only these two: any other change makes everything new, as every
 * change did before v55, so nothing that is kept by too little can come to show an old wall. What reads these two is few enough
 * to go through (DECISIONS, v55).
 */
const SHARING: readonly List[] = ['stairs', 'railings']

const text = (value: unknown) => JSON.stringify(value)

/** The lists of the house that do not say the same in both. */
export function changedLists(before: HouseDoc, after: HouseDoc): List[] {
  const lists = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<List>
  return [...lists].filter((list) => before[list] !== after[list] && text(before[list]) !== text(after[list]))
}

/**
 * `after`, with the object `before` has for each item that says the same. The others are copied: what was read from an item while
 * a change was being made may be kept by that object, and is not to be read again for the new house.
 */
export function keepItems<Item>(before: Record<Id, Item>, after: Record<Id, Item>): Record<Id, Item> {
  return Object.fromEntries(Object.entries(after).map(([id, item]) => [id, Object.hasOwn(before, id) && text(before[id]) === text(item) ? before[id] : structuredClone(item)]))
}

/** Whether these changes leave every other list its objects. */
export const sharesTheRest = (changed: readonly List[]): boolean => changed.every((list) => SHARING.includes(list))

const rests = new WeakMap<HouseDoc, object>()

/**
 * What stands for all of a house but its stairs and railings: one object for all the houses that share those lists, and the house
 * itself while none does. What reads neither of the two is kept by it in place of the house, and so is not worked out again after
 * a change of theirs.
 */
export const restOf = (doc: HouseDoc): object => rests.get(doc) ?? doc

/** For a house that is published as the object it was changed in: nothing read from it before that is kept for it. */
export function startAnew(doc: HouseDoc): HouseDoc {
  rests.set(doc, {})
  return doc
}

/** `after` with the lists and the items of `before` that say the same; for changes that share the rest. */
export function keepUntouched(before: HouseDoc, after: HouseDoc, changed: readonly List[]): HouseDoc {
  const next = {
    ...after,
    ...before,
    stairs: changed.includes('stairs') ? keepItems(before.stairs, after.stairs) : before.stairs,
    railings: changed.includes('railings') ? keepItems(before.railings, after.railings) : before.railings,
  }
  rests.set(next, restOf(before))
  return next
}

/** Whether two houses have the very same lists, but for stairs and railings. */
function haveSameLists(one: HouseDoc, other: HouseDoc): boolean {
  const lists = [...new Set([...Object.keys(one), ...Object.keys(other)])] as List[]
  return sharesTheRest(lists.filter((list) => one[list] !== other[list]))
}

/**
 * The steps of the history, with copies in place of the last houses, all those that share their lists. What was worked out for a
 * house, a list or an item lives as long as that does, some 0.3 MB a house of forty rooms, and once anything but stairs and
 * railings has changed the next house has no use for it. They are copied together, so they go on sharing their lists.
 */
export function letGo<Step extends { doc: HouseDoc }>(steps: readonly Step[]): Step[] {
  const last = steps[steps.length - 1]
  const run = steps.slice(steps.findLastIndex(({ doc }) => !haveSameLists(doc, last.doc)) + 1)
  const docs = structuredClone(run.map(({ doc }) => doc))
  return [...steps.slice(0, steps.length - run.length), ...run.map((step, i) => ({ ...step, doc: docs[i] }))]
}

const published = new WeakSet<HouseDoc>()
const publishedLists = new WeakSet<object>()

/** Under the tests a published house cannot be written to: a write throws. */
export function sealInTests(value: unknown): void {
  if (import.meta.env.MODE !== 'test' || typeof value !== 'object' || value === null || Object.isFrozen(value)) return
  Object.freeze(value)
  Object.values(value).forEach(sealInTests)
}

/** v56: this house is the one the app shows from now on, and is not written to again (see isPublished). */
export function publish(doc: HouseDoc): HouseDoc {
  published.add(doc)
  for (const list of Object.values(doc)) if (typeof list === 'object' && list !== null) publishedLists.add(list)
  sealInTests(doc)
  return doc
}

/**
 * Whether a house was published, by the store or as the view of such a one: nothing writes to it (sealInTests), so what was
 * read from it once holds for good. A working copy may change between two reads, and is to be looked through each time.
 */
export const isPublished = (doc: HouseDoc): boolean => published.has(doc)

/** Whether a list (its walls, its storeys) is one of a published house: that is not written to either, and may stand in a copy of the house. */
export const isPublishedList = (list: object): boolean => publishedLists.has(list)

interface Shown {
  doc: HouseDoc
  view: HouseDoc
}

/** The view of a house with repeats, with what the view before it had where only stairs or railings changed in the house itself. */
export function keepShown(last: Shown, { doc, view }: Shown): HouseDoc {
  if (!haveSameLists(last.doc, doc)) return view
  const changed = changedLists(last.view, view)
  return sharesTheRest(changed) ? keepUntouched(last.view, view, changed) : view
}
