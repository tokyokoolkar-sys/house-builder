// v15 track R: a stair's handrails, flight by flight (SPEC v15 rules 10 and 11). Each rail is worked out in its flight's own
// frame, as FlightParts turns it: x climbs from the flight's foot, y is up from the stair's base, z is across, +z the
// climber's right. Landings and spiral posts are not railed yet: a handrail stops at the flights.
import { HANDRAIL_HEIGHT } from '../../core/constants'
import type { StairFlight } from '../../core/stairs'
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
export function flightRails(flight: Pick<StairFlight, 'risers' | 'bottom' | 'top'>, width: number, sides: readonly HandrailSide[]): FlightRail[] {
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
