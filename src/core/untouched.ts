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

/** `after` with the lists and the items of `before` that say the same; for changes that share the rest. */
export function keepUntouched(before: HouseDoc, after: HouseDoc, changed: readonly List[]): HouseDoc {
  return {
    ...after,
    ...before,
    stairs: changed.includes('stairs') ? keepItems(before.stairs, after.stairs) : before.stairs,
    railings: changed.includes('railings') ? keepItems(before.railings, after.railings) : before.railings,
  }
}

interface Shown {
  doc: HouseDoc
  view: HouseDoc
}

/** The view of a house with repeats, with what the view before it had where only stairs or railings changed in the house itself. */
export function keepShown(last: Shown, { doc, view }: Shown): HouseDoc {
  const lists = [...new Set([...Object.keys(last.doc), ...Object.keys(doc)])] as List[]
  if (!sharesTheRest(lists.filter((list) => last.doc[list] !== doc[list]))) return view
  const changed = changedLists(last.view, view)
  return sharesTheRest(changed) ? keepUntouched(last.view, view, changed) : view
}
