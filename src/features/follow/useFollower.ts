// v48 (SPEC v48 rule 5): the follower a part belongs to.
import { useHouse } from '../../core/store'
import type { Follower, Id } from '../../core/types'
import { partRecords } from './links'
import type { PartKind } from './pairs'

/** The follower whose part `id` is, or undefined for an ordinary part. */
export function useFollowerOf(kind: PartKind, id: Id | undefined): Follower | undefined {
  return useHouse((s) => {
    if (id === undefined) return undefined
    const records = partRecords(s.doc, kind)
    const name = Object.hasOwn(records, id) ? records[id].follower : undefined
    return name !== undefined ? s.doc.followers?.[name] : undefined
  })
}
