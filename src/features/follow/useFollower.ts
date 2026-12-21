// v48 (SPEC v48 rule 5): the follower a part belongs to, for its card.
import { useHouse } from '../../core/store'
import type { Follower, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { followerGroup } from './group'
import { partRecords } from './links'
import type { PartKind } from './pairs'

/** The kind of the selection when it is two or more parts of one follower, whose card is its kind's (rule 5). */
export function useFollowerGroup(): PartKind | null {
  const selected = useUI((s) => (s.tool === 'select' ? s.selected : null))
  const doc = useHouse((s) => s.doc)
  return selected ? followerGroup(doc, selected) : null
}

/**
 * The id a part's card shows: the selected part of `kind`, or the first of a follower's parts selected together (they
 * share what the card edits, settle.ts).
 */
export function useCardId(kind: PartKind): Id | undefined {
  const one = useUI((s) => (s.selection?.kind === kind ? s.selection.id : undefined))
  const first = useUI((s) => (s.selection === null && s.selected[0]?.kind === kind ? s.selected[0].id : undefined))
  const group = useFollowerGroup()
  return one ?? (group === kind ? first : undefined)
}

/** The follower whose part `id` is, or undefined for an ordinary part. */
export function useFollowerOf(kind: PartKind, id: Id | undefined): Follower | undefined {
  return useHouse((s) => {
    if (id === undefined) return undefined
    const records = partRecords(s.doc, kind)
    const name = Object.hasOwn(records, id) ? records[id].follower : undefined
    return name !== undefined ? s.doc.followers?.[name] : undefined
  })
}
