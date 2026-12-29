// The one call every snapping tool makes (SPEC v11 rule 1): object snap or grid, and the marker.
import { snapsOff, toCentimetre } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { objectSnapAllowed, useSnapMark } from './markStore'
import { resolveSnap, snapTargets, type SnapProfile, type SnapTarget } from './objectSnap'

export interface PlanSnapRequest {
  /** the pointer on the tool's plane, in plan */
  point: Vec2
  /** that plane's height, for the marker */
  y: number
  levelId: Id
  /** snap reach in metres at the point: useSnapRadius() or eventSnapRadius() */
  radius: number
  /** the pointer event's Ctrl: held, no object snap */
  ctrlKey?: boolean
  /** the tool's catch rules; ignored when `targets` is given */
  profile?: SnapProfile
  /** the objects being drawn or dragged (a node drag: its own shape; a junction drag: every wall at it) */
  exclude?: ReadonlySet<Id>
  /** the tool's own targets (columns: columnSnapTargets) instead of snapTargets */
  targets?: readonly SnapTarget[]
  /** more targets on top of snapTargets (roofs: column centres) */
  extraTargets?: readonly SnapTarget[]
  /** the tool's grid, as before v11: snapToGrid(p, wallStep()) or snapToGrid(p, shapeStep()) */
  grid: (p: Vec2) => Vec2
}

/**
 * Where the point lands, with the marker shown for a catch and hidden otherwise. The caller still clamps to
 * the lot, as it did. Call `clearSnapMark` when the draft or drag ends or is cancelled.
 */
export function snapPlanPoint(request: PlanSnapRequest): Vec2 {
  // v56 (SPEC v56 rules 11 and 14): with Alt held neither, nor any mark.
  if (snapsOff()) {
    clearSnapMark()
    return toCentimetre(request.point)
  }
  const allowed = objectSnapAllowed(request)
  const targets = !allowed
    ? []
    : (request.targets ?? [
        ...snapTargets(useHouse.getState().doc, request.levelId, { profile: request.profile, exclude: request.exclude }),
        ...(request.extraTargets ?? []),
      ])
  const { at, hit } = resolveSnap(request.point, targets, request.radius, request.grid, allowed)
  useSnapMark.getState().show(hit ? { ...hit, y: request.y } : null)
  return at
}

export const clearSnapMark = (): void => useSnapMark.getState().show(null)
