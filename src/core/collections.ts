// v18: which field of the house holds each kind of object. Every kind's field is its name plus "s", except furniture
// (SPEC v18 rule 1 names the field `furniture`), so the code that reaches a collection by its kind goes through here.
import type { HouseDoc, SelectionKind } from './types'

export type FieldOf<K extends SelectionKind> = K extends 'furniture' ? 'furniture' : `${K}s`

/** The name of the house's field that holds objects of this kind. */
export function fieldOf<K extends SelectionKind>(kind: K): FieldOf<K> {
  return (kind === 'furniture' ? 'furniture' : `${kind}s`) as FieldOf<K>
}

/** The house's collection of objects of this kind. */
export function recordsOf<K extends SelectionKind, D extends Pick<HouseDoc, FieldOf<K>>>(doc: D, kind: K): D[FieldOf<K>] {
  return doc[fieldOf(kind)]
}
