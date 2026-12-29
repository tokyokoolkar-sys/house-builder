// v48 (SPEC v48 rules 4, 5, 7, 10): what the Follow row, the "Follows" group and the "Followed by" list do, one commit
// each. Plain functions, so the components beside them export components only.
import { useHouse } from '../../core/store'
import type { Follower, FollowPair, HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { outsideSide } from '../walls/thickness'
import { derive, DOES_NOT_FIT } from './derive'
import { dropFollower, partsOf } from './links'
import { isRoomFollower, newFollower, PAIRS, type SourceKind } from './pairs'

/** A follower a press would add: the pair's defaults, a wall pair on the wall's outside face (else Side A). */
export function prospective(doc: HouseDoc, pair: FollowPair, source: Id, id: Id = 'new'): Follower {
  const wall = PAIRS[pair].source === 'wall' && Object.hasOwn(doc.walls, source) ? doc.walls[source] : undefined
  return newFollower(id, pair, source, wall ? (outsideSide(doc, wall) ?? 'left') : 'left')
}

/** Why a press would add nothing (rule 4): the follower would draw nothing; null when it would draw. */
export function followProblem(doc: HouseDoc, pair: FollowPair, source: Id): string | null {
  const made = derive(doc, prospective(doc, pair, source))
  return made.parts.length > 0 ? null : (made.reason ?? DOES_NOT_FIT)
}

/** The selections of a follower's parts. */
export function followerSelection(doc: HouseDoc, follower: Pick<Follower, 'id' | 'pair'>): Selection[] {
  const kind = PAIRS[follower.pair].makes
  return partsOf(doc, follower).map((part) => ({ kind, id: part.id }))
}

/** Selects a follower's parts (rule 5: all of them, as a group); none drawn, nothing changes. */
export function selectFollower(id: Id): void {
  const { doc } = useHouse.getState()
  const follower = doc.followers?.[id]
  if (!follower) return
  const parts = followerSelection(doc, follower)
  if (parts.length) useUI.getState().setSelected(parts)
}

/** Rule 4: one undo step, "Follow: Floor" and so on, adding the follower with its defaults; then its parts are selected. */
export function follow(pair: FollowPair, source: Id): boolean {
  const { doc, commit } = useHouse.getState()
  if (followProblem(doc, pair, source)) return false
  const id = crypto.randomUUID()
  const follower = prospective(doc, pair, source, id)
  commit(`Follow: ${PAIRS[pair].step ?? PAIRS[pair].label}`, (draft) => void (draft.followers = { ...draft.followers, [id]: follower }))
  selectFollower(id)
  return true
}

/** Rule 7: one undo step, "Unlink": the record goes and its parts stay exactly as drawn, ordinary parts. */
export function unlink(id: Id): void {
  useHouse.getState().commit('Unlink', (draft) => dropFollower(draft, id, 'keep'))
}

/** Rule 10: a follower that draws nothing removed from its source's "Followed by" row, one undo step. */
export function removeFollower(id: Id): void {
  useHouse.getState().commit('Remove follower', (draft) => dropFollower(draft, id, 'delete'))
}

/** One of a follower's settings changed, one undo step named for it; its parts follow in the same step. */
export function setFollow(id: Id, label: string, patch: Partial<Follower>): void {
  useHouse.getState().commit(label, (draft) => {
    const follower = draft.followers?.[id]
    if (!follower) return
    // A setting left out (This wall, Flat) is absent from the record, as a new follower's is.
    const next: Record<string, unknown> = { ...follower, ...patch }
    for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key]
    draft.followers![id] = next as unknown as Follower
  })
  // Asked from the follower's card: the parts it makes now (Whole run may make two where This wall made one) stay selected.
  selectFollower(id)
}

/** "Select source": the wall, floor or roof the follower follows; a room's, its walls (v49). */
export function selectSource(id: Id): void {
  const { doc } = useHouse.getState()
  const follower = doc.followers?.[id]
  if (!follower) return
  if (isRoomFollower(follower)) {
    const walls = [...new Set(follower.room.map((wall) => wall.id))].filter((wall) => Object.hasOwn(doc.walls, wall))
    if (walls.length) useUI.getState().setSelected(walls.map((wall): Selection => ({ kind: 'wall', id: wall })))
    return
  }
  const kind = PAIRS[follower.pair].source as Exclude<SourceKind, 'room'>
  useUI.getState().setSelection({ kind, id: follower.source })
}
