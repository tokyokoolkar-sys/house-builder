import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { PLAN_CUT_HEIGHT, WALL_CUT_HEIGHT } from '../../core/constants'
import { activeLevel, bottomOf, hangsOver, wallRisesInto, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'

/** The walls the camera is cutting away; only meaningful in the 'cutaway' mode (active level only). */
export const useCutStore = create<{ cut: ReadonlySet<Id> }>()(() => ({ cut: new Set<Id>() }))

/** Safe to call every frame: nothing is published unless the set differs. */
export function setCutWalls(next: ReadonlySet<Id>): void {
  const { cut } = useCutStore.getState()
  if (next.size === cut.size && [...next].every((id) => cut.has(id))) return
  useCutStore.setState({ cut: next })
}

/** The house as it is drawn: a copy of a repeat is as high as the wall it is made of, and stands where that does. */
const shown = () => houseView(useHouse.getState().doc)

/** The wall's full drawn height from its bottom, and whether it stands on the active level (a wall not in the doc does). */
function wallPlace(wallId: Id): { full: number; onActive: boolean } {
  const doc = shown()
  const active = activeLevel(doc, useUI.getState().activeLevelId)
  const wall = doc.walls[wallId]
  const bottom = wall ? bottomOf(wall) : 0
  const full = (wall ? wallTop(doc, wall) : active.height) - bottom
  return { full, onActive: !wall || wall.levelId === active.id }
}

/**
 * How tall the wall is drawn, from its own bottom (v13: a wall on a platform starts there): its full height
 * (wallTop: a tall wall rises past its level), or WALL_CUT_HEIGHT when cut, a stub on what it stands on. Only the active level's walls are ever cut
 * ('down': all of them; 'cutaway': the camera's set). A wall that is not in the doc gets the
 * active level's height. v14: Plan cuts every wall of the active level at PLAN_CUT_HEIGHT, whatever the cutaway
 * (SPEC v14 rule 7), so the plan shows doors and low windows as gaps. v24: 0 for a wall Plan shows as hanging (planHangs).
 */
export function cutHeight(wallId: Id): number {
  const { cutaway, cameraMode } = useUI.getState()
  // v24 (SPEC H6): Plan draws nothing of a wall hanging over the active level (its openings and facade go with it).
  if (planHangs(wallId)) return 0
  const { full, onActive } = wallPlace(wallId)
  if (!onActive) return full
  if (cameraMode === 'plan') return Math.min(full, PLAN_CUT_HEIGHT)
  const isCut = cutaway === 'down' || (cutaway === 'cutaway' && useCutStore.getState().cut.has(wallId))
  return isCut ? Math.min(full, WALL_CUT_HEIGHT) : full
}

/**
 * v24 (SPEC H6): whether Plan shows this wall as hanging over the active level (its bottom HANG_HEIGHT or more over that
 * floor): no body and no section, only a dashed outline. Never out of Plan.
 */
export function planHangs(wallId: Id): boolean {
  const { cameraMode, activeLevelId } = useUI.getState()
  if (cameraMode !== 'plan') return false
  const doc = shown()
  const wall = doc.walls[wallId]
  const { id } = activeLevel(doc, activeLevelId)
  // Only a wall of the active level, or one rising into it, can hang over it; the levels above are not drawn.
  return !!wall && (wall.levelId === id || wallRisesInto(doc, wall, id)) && hangsOver(doc, wall, id)
}

/** v14: whether Plan cuts this wall, so that its cut top is drawn in the section colour (SPEC v14 rule 7). */
export function planSectioned(wallId: Id): boolean {
  if (useUI.getState().cameraMode !== 'plan' || planHangs(wallId)) return false
  const { full, onActive } = wallPlace(wallId)
  return onActive && full > PLAN_CUT_HEIGHT + 1e-6
}

/** Calls `changed` on anything a cut reads: the UI, the cutaway's set and the house. */
export function subscribeCuts(changed: () => void): () => void {
  const unsubscribe = [useUI.subscribe(changed), useCutStore.subscribe(changed), useHouse.subscribe(changed)]
  return () => unsubscribe.forEach((stop) => stop())
}

/**
 * How tall the wall is drawn right now, from its bottom (see cutHeight).
 * Re-renders only when that answer changes for this wall.
 */
export function useWallCutHeight(wallId: Id): number {
  return useSyncExternalStore(subscribeCuts, () => cutHeight(wallId))
}

/** Whether Plan shows this wall as hanging right now (see planHangs). */
export function usePlanHanging(wallId: Id): boolean {
  return useSyncExternalStore(subscribeCuts, () => planHangs(wallId))
}

/** Whether Plan cuts this wall right now (see planSectioned). */
export function usePlanSectioned(wallId: Id): boolean {
  return useSyncExternalStore(subscribeCuts, () => planSectioned(wallId))
}
