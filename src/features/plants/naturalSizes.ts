import type { PlantForm } from './grow'

/** v52: the size each form is grown in, metres: across and high. A hedge is grown at the size it is asked for. */
export const NATURAL_SIZES: Record<PlantForm, readonly [across: number, high: number]> = {
  broad: [4.4, 6],
  spreading: [6.6, 4.8],
  column: [1.7, 7],
  stems: [3.4, 6.6],
  conifer: [3.2, 7],
  palm: [4, 6],
  loose: [1.3, 1.2],
  flowering: [1.3, 1.2],
  clipped: [0.8, 0.8],
  grass: [1.6, 0.95],
  hedge: [1, 1],
}
