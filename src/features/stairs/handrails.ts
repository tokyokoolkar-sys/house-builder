// v15 track R: a stair's handrails, flight by flight (SPEC v15 rules 10 and 11). Each rail is worked out in its flight's own
// frame, as FlightParts turns it: x climbs from the flight's foot, y is up from the stair's base, z is across, +z the
// climber's right. Landings and spiral posts are not railed yet: a handrail stops at the flights.
import { HANDRAIL_HEIGHT } from '../../core/constants'
import type { StairFlight, StairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { flightTreads } from './stairGeometry'

/** a handrail's square section, and its post's side, metres */
export const HANDRAIL_SECTION = 0.04
export const HANDRAIL_POST = 0.05
/** the rail sits over the stringer, this far in from the stair's edge */
export const HANDRAIL_INSET = 0.025

export type HandrailSide = 'left' | 'right'
export interface Point3 {
  x: number
  y: number
  z: number
}
/** One flight's rail on one side, from its foot to its head, in the flight's frame. */
export interface FlightRail {
  side: HandrailSide
  from: Point3
  to: Point3
  /** a post at each end, standing on the tread's nosing and up to the rail */
  posts: Point3[]
}

/** The sides a stair's handrail takes: none, one, or both (absent = none). */
export function handrailSides(handrail: Stair['handrail']): HandrailSide[] {
  if (handrail === 'both') return ['left', 'right']
  return handrail ? [handrail] : []
}

/** The climber's left is -z, the right +z (see StairParts). */
const sideZ = (side: HandrailSide, width: number): number => (side === 'left' ? -1 : 1) * (width / 2 - HANDRAIL_INSET)

/** The rails of one straight flight: along its treads' nosings, HANDRAIL_HEIGHT above them, with a post at each end. */
export function flightRails(flight: Pick<StairFlight, 'risers' | 'bottom' | 'top' | 'going'>, width: number, sides: readonly HandrailSide[]): FlightRail[] {
  const spans = flightTreads(flight)
  if (spans.length === 0) return []
  const first = spans[0]
  const last = spans[spans.length - 1]
  return sides.map((side) => {
    const z = sideZ(side, width)
    const from = { x: first.from, y: first.top + HANDRAIL_HEIGHT, z }
    const to = { x: last.to, y: last.top + HANDRAIL_HEIGHT, z }
    return {
      side,
      from,
      to,
      posts: [
        { x: first.from, y: first.top, z },
        { x: last.to, y: last.top, z },
      ],
    }
  })
}

/** A spiral's rail is sampled at most this far apart round the post, radians. */
export const SPIRAL_SAMPLE = (10 * Math.PI) / 180

/** A rail point in the stair's own frame: f and s on plan, y up from the stair's base. */
export interface RailPoint {
  f: number
  y: number
  s: number
}
/**
 * One handrail, as one polyline the whole way up: "left" and "right" along the flights (the climber's sides, across
 * the landings too); "outer" and "inner" round a spiral (outer for any handrail, inner for "both"). Posts stand at
 * each point, from the tread up to the rail.
 */
export interface StairRail {
  side: 'left' | 'right' | 'outer' | 'inner'
  points: RailPoint[]
}

/** The flight's point at `along` and across `side`, in the stair's frame (as StairParts and meets place them). */
function flightPoint(flight: Pick<StairFlight, 'at' | 'along'>, along: number, side: number): RailPoint {
  const across = { f: -flight.along.s, s: flight.along.f }
  return {
    f: flight.at.f + flight.along.f * along + across.f * side,
    y: 0,
    s: flight.at.s + flight.along.s * along + across.s * side,
  }
}

/**
 * A stair's handrails in its own frame (SPEC v15 rule 10): each side runs along every flight at HANDRAIL_HEIGHT over
 * the nosings, and carries on across each landing to the next flight, so an L or U stays one rail. A spiral's rail
 * follows its outer edge, sampled every SPIRAL_SAMPLE radians, and "both" adds the inner one round the post.
 */
export function stairRails(stair: Pick<Stair, 'width' | 'handrail'>, plan: StairPlan): StairRail[] {
  const sides = handrailSides(stair.handrail)
  if (sides.length === 0) return []
  if (plan.spiral) {
    const { post, radius, treads } = plan.spiral
    const outer = pathRound(treads, radius - HANDRAIL_INSET)
    const rails: StairRail[] = [{ side: 'outer', points: outer }]
    if (stair.handrail === 'both') rails.push({ side: 'inner', points: pathRound(treads, post + HANDRAIL_INSET) })
    return rails
  }
  return sides.map((side) => {
    const z = sideZ(side, stair.width)
    const points = plan.flights.flatMap((flight, i) => {
      const spans = flightTreads(flight)
      const first = spans[0]
      const last = spans[spans.length - 1]
      const start = { ...flightPoint(flight, first.from, z), y: first.top + HANDRAIL_HEIGHT }
      const end = { ...flightPoint(flight, last.to, z), y: last.top + HANDRAIL_HEIGHT }
      return i === 0 ? [start, end] : [...outerCorners(plan, z), start, end]
    })
    return { side, points }
  })
}

/**
 * v26: the corners an L or U's rail on the outside of the turn takes round its landing, HANDRAIL_INSET in from the
 * landing's edges, at HANDRAIL_HEIGHT over it. Straight from the first flight's head to the next flight's foot, that rail
 * crossed the landing at hand height, in the way of anyone turning on it. The rail on the inside of the turn needs none.
 */
function outerCorners(plan: StairPlan, z: number): RailPoint[] {
  const [first, second] = plan.flights
  const landing = plan.landing
  if (!landing || !second) return []
  // Which way the stair turns across the first flight (+s or -s), and whether this rail is on the far side of it.
  const turn = Math.sign(second.at.s - first.at.s)
  if (turn === 0 || z * turn >= 0) return []
  const [minS, maxS] = [Math.min(landing.from.s, landing.to.s), Math.max(landing.from.s, landing.to.s)]
  const far = Math.max(landing.from.f, landing.to.f) - HANDRAIL_INSET
  const near = turn > 0 ? minS + HANDRAIL_INSET : maxS - HANDRAIL_INSET
  const y = landing.top + HANDRAIL_HEIGHT
  const corners: RailPoint[] = [{ f: far, y, s: near }]
  // A U turns right round: its rail runs on along the landing's far edge to the side the second flight climbs from.
  if (plan.kind === 'u') corners.push({ f: far, y, s: turn > 0 ? maxS - HANDRAIL_INSET : minS + HANDRAIL_INSET })
  return corners
}

/** The rail round a spiral at radius r: a point per tread and sample between, each at its tread's height. */
function pathRound(treads: { angle: number; top: number }[], r: number): RailPoint[] {
  const points: RailPoint[] = []
  treads.forEach((tread, i) => {
    const next = treads[i + 1]
    const steps = next ? Math.max(1, Math.ceil(Math.abs(next.angle - tread.angle) / SPIRAL_SAMPLE)) : 1
    const count = next ? steps : 1
    for (let k = 0; k < count; k++) {
      const t = k / steps
      const angle = tread.angle + (next ? (next.angle - tread.angle) * t : 0)
      const top = tread.top + (next ? (next.top - tread.top) * t : 0)
      points.push({ f: r * Math.cos(angle), y: top + HANDRAIL_HEIGHT, s: r * Math.sin(angle) })
    }
  })
  return points
}
