// A stair's side view, without three.js. `along` runs from the foot the way it climbs; `up` is from the level's floor.
import { STAIR_TREAD } from '../../core/constants'
import { stairLength, stairRise, stairRisers } from '../../core/stairs'

/** how deep a side rail is, measured square to it */
const STRINGER_DEPTH = 0.25

export interface TreadSpan {
  from: number
  to: number
  /** the walking surface */
  top: number
}

/** One tread fewer than risers: the last step up is onto the floor above. */
export function treadSpans(height: number): TreadSpan[] {
  const rise = stairRise(height)
  return Array.from({ length: stairRisers(height) - 1 }, (_, k) => ({
    from: k * STAIR_TREAD,
    to: (k + 1) * STAIR_TREAD,
    top: (k + 1) * rise,
  }))
}

export interface ProfilePoint {
  along: number
  up: number
}

/**
 * A side rail's outline. Its top edge is the line through the tread nosings, from one rise above the foot to the
 * full height over the head; the floor cuts off its lower end.
 */
export function stringerProfile(height: number): ProfilePoint[] {
  const rise = stairRise(height)
  const length = stairLength(height)
  const slope = rise / STAIR_TREAD
  // The depth is square to the rail; this is the same depth measured straight down.
  const drop = STRINGER_DEPTH * Math.hypot(1, slope)
  return [
    { along: 0, up: 0 },
    { along: (drop - rise) / slope, up: 0 },
    { along: length, up: height - drop },
    { along: length, up: height },
    { along: 0, up: rise },
  ]
}
