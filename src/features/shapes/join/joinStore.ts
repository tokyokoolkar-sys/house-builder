// What the joins are doing right now (SPEC v16 rule 17): whether the union library is in, and which joins could not be
// unioned (their members then draw apart, with the red edge). Not saved, not in history.
import { create } from 'zustand'
import { csgReady, loadManifold } from '../../../core/csg'
import type { Id } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { CUT_FAILED } from '../cut/cutStore'

interface JoinState {
  /** the cut library (which holds the union) has loaded */
  ready: boolean
  /** joins whose union could not be made, by join id */
  failed: Readonly<Record<Id, true>>
}

export const useJoinState = create<JoinState>()(() => ({ ready: csgReady(), failed: {} }))

/** Whether a join's union could not be made: its members draw apart. */
export const useJoinFailed = (join: Id | undefined): boolean => useJoinState((s) => join !== undefined && s.failed[join] === true)

/** A join's union came out (failed) or went (its join is gone, or it works again). Says so once, when it newly fails. */
export function setJoinFailed(join: Id, failed: boolean): void {
  const { failed: before } = useJoinState.getState()
  if ((before[join] === true) === failed) return
  const next = { ...before }
  if (failed) next[join] = true
  else delete next[join]
  if (failed) useUI.getState().toast(CUT_FAILED)
  useJoinState.setState({ failed: next })
}

/** Loads the library the first time a join has members to union; a failed load is told once, and tried again next time. */
export function needJoinLibrary(): void {
  if (useJoinState.getState().ready) return
  loadManifold().then(
    () => useJoinState.setState({ ready: true }),
    () => useUI.getState().toast('Cuts could not be loaded'),
  )
}
