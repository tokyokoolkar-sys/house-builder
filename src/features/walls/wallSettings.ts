// What the wall tool draws next: its thickness and which face of the drawn line the body sits on (SPEC v12 rules 9, 11).
// Not saved in the house.
import { create } from 'zustand'
import { WALL_THICKNESS } from '../../core/constants'

/** Where the body sits across the line as it is drawn: centred, or wholly left or right of it. */
export type DrawOn = 'centre' | 'left' | 'right'

export const useWallSettings = create<{ thickness: number; drawOn: DrawOn }>()(() => ({
  thickness: WALL_THICKNESS,
  drawOn: 'centre',
}))
