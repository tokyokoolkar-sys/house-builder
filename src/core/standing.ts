// v13 (SPEC rule 12): what stands on a platform goes up and down with it. Phase A stub: nothing moves yet.
import type { HouseDoc, Id } from './types'

/**
 * Inside a commit, after floor `floorId`'s height changed from `from`: the walls, columns and stairs standing on it
 * (bottom equal to `from`, foot on its outline) take its new height as their bottom.
 */
export function carryStanding(draft: HouseDoc, floorId: Id, from: number): void {
  void draft
  void floorId
  void from
}
