// A stair's side view, without three.js. `along` runs from a flight's foot the way it climbs; `up` is from its foot.
import { STAIR_TREAD } from '../../core/constants'
import { stairRise, stairRisers, type StairFlight } from '../../core/stairs'

/** how deep a side rail is, measured square to it */
const STRINGER_DEPTH = 0.25

export interface TreadSpan {
  from: number
  to: number
  /** the walking surface */
  top: number
}

/** A flight's treads: one fewer than its risers, as its last step up is onto a landing or the floor above. */
export function flightTreads(flight: Pick<StairFlight, 'risers' | 'bottom' | 'top'>): TreadSpan[] {
  const rise = (flight.top - flight.bottom) / flight.risers
  return Array.from({ length: flight.risers - 1 }, (_, k) => ({
    from: k * STAIR_TREAD,
    to: (k + 1) * STAIR_TREAD,
    top: flight.bottom + (k + 1) * rise,
  }))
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
 * A side rail's outline for a flight of `risers` climbing `climb` metres, from its own foot. Its top edge is the
 * line through the tread nosings, from one rise above the foot to the full climb over the head; the floor (or the
 * landing it starts from) cuts off its lower end.
 */
export function flightProfile(risers: number, climb: number): ProfilePoint[] {
  const rise = climb / risers
  const length = (risers - 1) * STAIR_TREAD
  const slope = rise / STAIR_TREAD
  // The depth is square to the rail; this is the same depth measured straight down.
  const drop = STRINGER_DEPTH * Math.hypot(1, slope)
  return [
    { along: 0, up: 0 },
    { along: (drop - rise) / slope, up: 0 },
    { along: length, up: climb - drop },
    { along: length, up: climb },
    { along: 0, up: rise },
  ]
}

/** A straight stair's side rail, from the level's floor to the full height. */
export const stringerProfile = (height: number): ProfilePoint[] => flightProfile(stairRisers(height), height)
