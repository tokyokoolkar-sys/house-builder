// Where a press lands for the wall and room tools, and for the measure tool that borrows them (SPEC v11 rule 1).
import { currentLevel } from '../../core/levels'
import { clampToLot } from '../../core/lot'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { snapPlanPoint, useSnapMark } from '../snapping'
import { wallGrid, type Catch } from './drawing'

/**
 * Where a press at `point` lands (SPEC v11 rule 1): the object snap or the wall grid, then the lot. Also
 * reports the catch, so a drag can tell an exact one from a line.
 */
export function landOn(point: Vec2, radius: number, y: number, ctrlKey: boolean): { at: Vec2; caught: Catch | null } {
  // Like snapPlanPoint, this reads the house in the store: the lot is its.
  const at = clampToLot(
    useHouse.getState().doc,
    snapPlanPoint({ point, y, levelId: currentLevel().id, radius, ctrlKey, profile: 'walls', grid: wallGrid }),
  )
  const hit = useSnapMark.getState().hit
  return { at, caught: hit ? { at, exact: hit.free !== true } : null }
}

