// v19 (SPEC rule 5): a floor finished in water is a pool. The floor is the pool's bottom, at its own height, and a flat
// water surface lies WATER_DROP under the rim, the level's ground (the floor's level height). Drawn only: the walker and
// furniture stand on the bottom, and the surface is never picked, walked on or snapped to. Pure.
import { GROUND_LEVEL_ID } from '../../core/constants'
import type { FloorShape } from '../../core/types'

/** how far under its rim a pool's water lies */
export const WATER_DROP = 0.05

/**
 * Where a floor's water surface lies, metres from its level's floor; null when it has none: not water, not on the
 * ground (only the ground has pits), or not sunk deeper than the water's own drop (at or above 0 water is only a finish).
 * `bottom` is the floor's top as drawn (its height, lifted a hair where sunken floors overlap).
 */
export function waterLevel(floor: Pick<FloorShape, 'finish' | 'height' | 'levelId'>, bottom = floor.height): number | null {
  if (floor.finish.kind !== 'water' || floor.levelId !== GROUND_LEVEL_ID || floor.height >= 0) return null
  return bottom < -WATER_DROP ? -WATER_DROP : null
}
