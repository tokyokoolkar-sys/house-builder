// How many panes an opening or a dormer's window draws (SPEC v21 rule P1): the stored grid, cut to what fits at
// PANE_MIN_WIDTH a pane, so a narrow window cannot fill up with bars. The stored panes are never changed.
import { PANE_MIN_WIDTH, PANES_ACROSS_MAX, PANES_DOWN_MAX } from '../../core/constants'
import type { Panes } from '../../core/types'

/** How many panes of at least PANE_MIN_WIDTH fit along a size in metres; never fewer than one. */
const fitting = (size: number): number => Math.max(1, Math.floor(size / PANE_MIN_WIDTH + 1e-9))

/** The panes drawn for a window of this size: the stored grid, capped to what fits. */
export function panesShown({ width, height, panes }: { width: number; height: number; panes: Panes }): Panes {
  return {
    across: Math.min(panes.across, fitting(width)),
    down: Math.min(panes.down, fitting(height)),
  }
}

/** The most panes a card offers for a window of this size: what fits, and never more than the save allows. */
export function paneLimits({ width, height }: { width: number; height: number }): Panes {
  return {
    across: Math.min(PANES_ACROSS_MAX, fitting(width)),
    down: Math.min(PANES_DOWN_MAX, fitting(height)),
  }
}
