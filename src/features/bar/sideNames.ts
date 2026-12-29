// v57 (SPEC v57 rule 19): what the two sides of a wall are called: Outside and Inside where it has a room on one side alone, else by where
// one stands.
import type { HouseDoc, Id, Side } from '../../core/types'
import { opposite, outsideSide } from '../walls/thickness'

export const [THIS_SIDE, OTHER_SIDE] = ['This side', 'Other side']

export interface NamedSide {
  label: string
  of: (id: Id) => Side
}

/** Those of one wall or of several, whose names are shared: `seen` is the side one sees of each. */
export function namedSides(doc: HouseDoc, ids: readonly Id[], seen: Readonly<Record<Id, string>>): readonly [NamedSide, NamedSide] {
  const outsides = new Map(ids.map((id) => [id, outsideSide(doc, doc.walls[id])]))
  const all = [...outsides.values()].every((side) => side !== null)
  const first = all ? (id: Id) => outsides.get(id) ?? 'left' : (id: Id): Side => (seen[id] === 'right' ? 'right' : 'left')
  return [
    { label: all ? 'Outside' : THIS_SIDE, of: first },
    { label: all ? 'Inside' : OTHER_SIDE, of: (id) => opposite(first(id)) },
  ]
}
