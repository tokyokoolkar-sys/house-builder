// Virtual ids (SPEC v12): the ids of a repeat's copies, which exist only in the house as shown (core/view).
import type { HouseDoc, Id } from './types'

/** Between the parts of a virtual id: `${repeatId}~${along}~${across}~${memberId}`. Never in a stored id. */
export const VIRTUAL_MARK = '~'

/** The id of a repeat's copy of one member, `along` and `across` steps from it (0, 0 is the member itself). */
export const virtualId = (repeatId: Id, along: number, across: number, memberId: Id): Id =>
  [repeatId, along, across, memberId].join(VIRTUAL_MARK)

/** The repeat a shown id belongs to, with its steps and the member it copies; null for a stored id. */
export function virtualOf(id: Id): { repeatId: Id; along: number; across: number; memberId: Id } | null {
  if (!id.includes(VIRTUAL_MARK)) return null
  const [repeatId, along, across, ...rest] = id.split(VIRTUAL_MARK)
  return { repeatId, along: Number(along), across: Number(across), memberId: rest.join(VIRTUAL_MARK) }
}

/** Throws when a doc about to be stored holds a virtual id: a copy must never be saved (dev only). */
export function assertNoVirtual(doc: HouseDoc): void {
  for (const key of ['walls', 'openings', 'floors', 'roofs', 'columns', 'railings', 'stairs', 'voids', 'rooms', 'shapes', 'repeats', 'furniture'] as const) {
    for (const id of Object.keys(doc[key])) {
      if (id.includes(VIRTUAL_MARK)) throw new Error(`A repeat's copy (${key}.${id}) was about to be stored`)
    }
  }
}
