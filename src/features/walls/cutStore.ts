import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { WALL_CUT_HEIGHT, WALL_HEIGHT } from '../../core/constants'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'

/** The walls the camera is cutting away; only meaningful in the 'cutaway' mode. */
export const useCutStore = create<{ cut: ReadonlySet<Id> }>()(() => ({ cut: new Set<Id>() }))

/** Safe to call every frame: nothing is published unless the set differs. */
export function setCutWalls(next: ReadonlySet<Id>): void {
  const { cut } = useCutStore.getState()
  if (next.size === cut.size && [...next].every((id) => cut.has(id))) return
  useCutStore.setState({ cut: next })
}

export function cutHeight(wallId: Id): number {
  const { cutaway } = useUI.getState()
  const isCut = cutaway === 'down' || (cutaway === 'cutaway' && useCutStore.getState().cut.has(wallId))
  return isCut ? WALL_CUT_HEIGHT : WALL_HEIGHT
}

function subscribe(changed: () => void): () => void {
  const unsubscribe = [useUI.subscribe(changed), useCutStore.subscribe(changed)]
  return () => unsubscribe.forEach((stop) => stop())
}

/**
 * How tall the wall is drawn right now: WALL_HEIGHT, or WALL_CUT_HEIGHT under
 * the cutaway. Re-renders only when that answer changes for this wall.
 */
export function useWallCutHeight(wallId: Id): number {
  return useSyncExternalStore(subscribe, () => cutHeight(wallId))
}
