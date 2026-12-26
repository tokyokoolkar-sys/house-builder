// A stair's side view, without three.js. `along` runs from a flight's foot the way it climbs; `up` is from its foot.
// v25: every length along a flight is its going (SPEC V21), read from the flight, never STAIR_TREAD.
import { stairPlan, type StairFlight, type StairLocal, type StairPlan } from '../../core/stairs'

/** how deep a side rail is, measured square to it */
export const STRINGER_DEPTH = 0.25
/** a tread's and a landing top's thickness */
export const TREAD_THICKNESS = 0.04
/** the block under a landing's top */
export const LANDING_DEPTH = 0.2

export interface TreadSpan {
  from: number
  to: number
  /** the walking surface */
  top: number
}

/** A flight's treads: one fewer than its risers, as its last step up is onto a landing or the floor above. */
export function flightTreads(flight: Pick<StairFlight, 'risers' | 'bottom' | 'top' | 'going'>): TreadSpan[] {
  const rise = (flight.top - flight.bottom) / flight.risers
  return Array.from({ length: flight.risers - 1 }, (_, k) => ({
    from: k * flight.going,
    to: (k + 1) * flight.going,
    top: flight.bottom + (k + 1) * rise,
  }))
}

/** A straight stair of this going (none: STAIR_TREAD) up a level `height` tall: its one flight. */
const straightFlight = (height: number, going?: number): StairFlight => stairPlan({ width: 1, going }, height).flights[0]

/** One tread fewer than risers: the last step up is onto the floor above. */
export const treadSpans = (height: number, going?: number): TreadSpan[] => flightTreads(straightFlight(height, going))

export interface ProfilePoint {
  along: number
  up: number
}

/**
 * A side rail's outline for a flight of `risers` climbing `climb` metres on treads `going` deep, from its own foot.
 * Its top edge is the line through the tread nosings, from one rise above the foot to the full climb over the head;
 * the floor (or the landing it starts from) cuts off its lower end.
 */
export function flightProfile(risers: number, climb: number, going: number): ProfilePoint[] {
  const rise = climb / risers
  const length = (risers - 1) * going
  const slope = rise / going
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
export function stringerProfile(height: number, going?: number): ProfilePoint[] {
  const flight = straightFlight(height, going)
  return flightProfile(flight.risers, height, flight.going)
}

/** The underside of one part of a stair: its plan ring, in the stair's frame, and how high its underside is over a point. */
export interface StairUnderside {
  part: 'flight' | 'landing'
  ring: StairLocal[]
  /** metres above the stair's bottom; linear across the ring, except a flight's foot, which is held at its bottom */
  height: (p: StairLocal) => number
}

/**
 * v25 (SPEC V16): the underside of each flight and landing, as StairParts draws them, for the space under a stair.
 * A flight's is its stringers' lower edge (flightProfile's), taken across the full width:
 * bottom + max(0, along * slope + rise - drop). A landing's is the foot of the block under its top. A spiral has none.
 */
export function stairUndersides(plan: StairPlan): StairUnderside[] {
  const half = plan.width / 2
  const parts: StairUnderside[] = plan.flights.map((flight) => {
    const rise = (flight.top - flight.bottom) / flight.risers
    const slope = rise / flight.going
    const drop = STRINGER_DEPTH * Math.hypot(1, slope)
    const length = (flight.risers - 1) * flight.going
    const across = { f: -flight.along.s, s: flight.along.f }
    const at = (along: number, side: number): StairLocal => ({
      f: flight.at.f + flight.along.f * along + across.f * side + 0,
      s: flight.at.s + flight.along.s * along + across.s * side + 0,
    })
    const alongOf = (p: StairLocal) => (p.f - flight.at.f) * flight.along.f + (p.s - flight.at.s) * flight.along.s
    return {
      part: 'flight',
      ring: [at(0, -half), at(length, -half), at(length, half), at(0, half)],
      height: (p: StairLocal) => flight.bottom + Math.max(0, alongOf(p) * slope + rise - drop),
    }
  })
  // v55: one for each landing, from the foot up.
  for (const { from, to, top } of plan.landings) {
    const under = top - TREAD_THICKNESS - LANDING_DEPTH
    parts.push({
      part: 'landing',
      ring: [from, { f: to.f, s: from.s }, to, { f: from.f, s: to.s }],
      height: () => under,
    })
  }
  return parts
}
