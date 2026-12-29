// v57 (SPEC v57 rule 20): what More says of following, once for every kind: over its own lines what it follows, under them what can be
// added along it and what follows it.
import { isPartKind } from '../follow/group'
import { FollowedBy, FollowRow, FollowsGroup } from '../follow/FollowRows'
import { PAIRS_OF, type SourceKind } from '../follow/pairs'
import type { BarThing } from './barThing'

const isSourceKind = (kind: string): kind is SourceKind => Object.hasOwn(PAIRS_OF, kind)

/** One thing, or the parts that follow another together; of several by themselves each may follow something else. */
export function Follows({ thing: { kind, id, ids } }: { thing: BarThing }) {
  return ids || !isPartKind(kind) ? null : <FollowsGroup kind={kind} id={id} />
}

export function Followers({ thing: { kind, id, ids } }: { thing: BarThing }) {
  if (ids || !isSourceKind(kind)) return null
  return (
    <>
      <FollowRow kind={kind} id={id} />
      <FollowedBy id={id} />
    </>
  )
}
