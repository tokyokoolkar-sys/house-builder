// v57 (SPEC v57 rule 9): what a part of the row keeps in this browser under a key of its own, never in the house file, and hearing what a
// hand changes on a thing, which counts as used for the next of its kind.
import { emptyDoc } from './doc'
import { parseDoc } from './save'
import { useHouse } from './store'
import type { HouseDoc, Id } from './types'
import { useUI } from './ui'

/** Merely touching localStorage can throw (some browsers block it): then nothing was kept. */
export function keptText(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** What was kept, whatever it is by now: null for none and for what is no text of ours. */
export function keptValue(text: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text ?? 'null')
    return typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown> | null) : null
  } catch {
    return null
  }
}

export function keep(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value))
  } catch {
    // Not kept: the tool still remembers for this page.
  }
}

/** A kept value as a house file would be read that has it, undefined where none could: `put` writes it into an empty house. */
export function asInHouse<T>(put: (doc: HouseDoc) => void, read: (doc: HouseDoc) => T): T | undefined {
  const doc = emptyDoc()
  put(doc)
  const back = parseDoc(JSON.stringify(doc))
  return back instanceof Error ? undefined : read(back)
}

/** Whatever changed the house, a card, the brush or a handle: only an undo, a redo and another house are nobody's hand on it. */
export const onHandChange = (heard: (now: HouseDoc, was: HouseDoc) => void): (() => void) =>
  useHouse.subscribe((state, last) => {
    const again = last.future.at(-1)?.doc === state.doc
    if (state.doc !== last.doc && !again && state.past.length > 0 && state.past.length >= last.past.length) heard(state.doc, last.doc)
  })

/**
 * The things of one list that were there before and are not the same now, each with how it was. Of several changed together the next one takes
 * after the one that the number stands on, which is the one selected last: that comes last here.
 */
export function changedOf<T extends { id: Id }>(now: Readonly<Record<Id, T>>, was: Readonly<Record<Id, T>>): [now: T, was: T][] {
  const { selected } = useUI.getState()
  const place = new Map(selected.map(({ id }, i) => [id, i]))
  return Object.values(now)
    .flatMap((one): [T, T][] => (Object.hasOwn(was, one.id) && was[one.id] !== one ? [[one, was[one.id]]] : []))
    .sort(([a], [b]) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1))
}
