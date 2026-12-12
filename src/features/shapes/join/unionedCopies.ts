// Which of a repeat's members have their copies drawn as unions now (SPEC v16 rule 17), for RepeatLayer to skip.
import { useMemo } from 'react'
import type { HouseDoc } from '../../../core/types'
import { useJoinState } from './joinStore'
import { repeatCopyPlan } from './repeatJoins'

/** The "repeat/member" keys of the members whose copies are drawn as unions now (see repeatCopyPlan). */
export function useUnionedCopies(doc: HouseDoc): Set<string> {
  const ready = useJoinState((s) => s.ready)
  const failed = useJoinState((s) => s.failed)
  return useMemo(() => repeatCopyPlan(doc, ready, failed).unioned, [doc, ready, failed])
}
