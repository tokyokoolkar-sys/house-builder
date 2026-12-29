// v57 (SPEC v57 rules 18 and 22): what has a bar without being selected (a dormer, a side of the street). Each kind keeps its own in a
// place of its own, which its record names; this asks the list.
import { useSyncExternalStore } from 'react'
import type { Id } from '../../core/types'
import { KINDS } from './kinds'
import type { HeldRecord, ThingKind } from './kinds/record'

export interface Held {
  kind: ThingKind
  id: Id
}

let last: Held | null = null
const records = (): { kind: ThingKind; held: HeldRecord }[] => KINDS.flatMap(({ thing }) => (thing?.held ? [{ kind: thing.kind, held: thing.held }] : []))

/** The one held now; the same object as long as it is the same thing. */
export function heldNow(): Held | null {
  let found: Held | null = null
  for (const { kind, held } of records()) {
    const id = held.now()
    if (id !== null) found ??= { kind, id }
  }
  if (found?.kind !== last?.kind || found?.id !== last?.id) last = found
  return last
}

export function subscribeHeld(heard: () => void): () => void {
  const off = records().map(({ held }) => held.subscribe(heard))
  return () => off.forEach((stop) => stop())
}

export const useHeld = (): Held | null => useSyncExternalStore(subscribeHeld, heldNow, heldNow)

export const letGoHeld = (): void => records().forEach(({ held }) => void (held.now() !== null && held.letGo()))

/** Delete, the key and the bar's button; false while nothing is held, when it is for the selection. */
export function removeHeld(): boolean {
  const now = heldNow()
  if (!now) return false
  records().find(({ kind }) => kind === now.kind)?.held.remove?.()
  return true
}
