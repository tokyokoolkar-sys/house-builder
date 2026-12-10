import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { WALL_CUT_HEIGHT } from '../../core/constants'
import { activeLevel, bottomOf, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'

/** The walls the camera is cutting away; only meaningful in the 'cutaway' mode (active level only). */
export const useCutStore = create<{ cut: ReadonlySet<Id> }>()(() => ({ cut: new Set<Id>() }))

/** Safe to call every frame: nothing is published unless the set differs. */
export function setCutWalls(next: ReadonlySet<Id>): void {
  const { cut } = useCutStore.getState()
  if (next.size === cut.size && [...next].every((id) => cut.has(id))) return
  useCutStore.setState({ cut: next })
}

/**
 * How tall the wall is drawn, from its own bottom (v13: a wall on a platform starts there): its full height
 * (wallTop: a tall wall rises past its level), or WALL_CUT_HEIGHT when cut, a stub on what it stands on. Only the active level's walls are ever cut
 * ('down': all of them; 'cutaway': the camera's set). A wall that is not in the doc gets the
 * active level's height.
 */
export function cutHeight(wallId: Id): number {
  const { cutaway, activeLevelId } = useUI.getState()
  const { doc } = useHouse.getState()
  const active = activeLevel(doc, activeLevelId)
  const wall = doc.walls[wallId]
  const bottom = wall ? bottomOf(wall) : 0
  const full = (wall ? wallTop(doc, wall) : active.height) - bottom
  if (wall && wall.levelId !== active.id) return full
  const isCut = cutaway === 'down' || (cutaway === 'cutaway' && useCutStore.getState().cut.has(wallId))
  return isCut ? Math.min(full, WALL_CUT_HEIGHT) : full
}

function subscribe(changed: () => void): () => void {
  const unsubscribe = [useUI.subscribe(changed), useCutStore.subscribe(changed), useHouse.subscribe(changed)]
  return () => unsubscribe.forEach((stop) => stop())
}

/**
 * How tall the wall is drawn right now, from its bottom (see cutHeight).
 * Re-renders only when that answer changes for this wall.
 */
export function useWallCutHeight(wallId: Id): number {
  return useSyncExternalStore(subscribe, () => cutHeight(wallId))
}
