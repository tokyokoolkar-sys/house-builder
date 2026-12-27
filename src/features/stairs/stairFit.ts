// v55 (SPEC v55 rule 7): what a stair's own shape allows, whatever stands round it. Pure: it reads the plan and nothing else.
import { STAIR_END_CLEAR } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { StairLocal, StairPlan } from '../../core/stairs'
import { clipToRect } from '../furniture/clashes'
import { LANDING_DEPTH, TREAD_THICKNESS, flightTreads } from './stairGeometry'

export const STAIR_TOO_FEW = 'Too few steps for its landings'
export const STAIR_NO_HEADROOM = 'No room to walk under it'
export const STAIR_HEAD_BLOCKED = 'It ends against itself'
export const STAIR_FOOT_BLOCKED = 'It blocks its own first step'

/** what is left between a part one walks on and the underside of the one over it, metres */
const HEADROOM = 2
/** from a part's walking surface to its underside: a tread or landing top, and what carries it */
const DEPTH = TREAD_THICKNESS + LANDING_DEPTH
/** two parts this little over each other only touch */
export const TOUCH = 0.02

/** A box on plan: its middle and half its size each way. */
interface Box {
  at: StairLocal
  half: StairLocal
}
/** A step or a landing, by where it comes on the way up: flights are whole numbers, the landings between them halves. */
interface Part extends Box {
  order: number
  top: number
}

const meet = (a: Box, b: Box): boolean =>
  Math.abs(a.at.f - b.at.f) < a.half.f + b.half.f - TOUCH && Math.abs(a.at.s - b.at.s) < a.half.s + b.half.s - TOUCH

/** Whether the stair's outline, the hole it cuts upstairs, comes further into this box than a touch. Every part lies in it. */
function holeIn(outline: readonly StairLocal[], { at, half }: Box): boolean {
  const [f, s] = [half.f - TOUCH, half.s - TOUCH]
  const inside = clipToRect(outline.map((p) => ({ x: p.f, z: p.s })), { x0: at.f - f, x1: at.f + f, z0: at.s - s, z1: at.s + s })
  return Math.abs(signedArea(inside)) > 1e-6
}

/** A box from the middle of an edge `from` metres along the way to `to`, and `width` across it. */
function boxAlong(at: StairLocal, along: StairLocal, from: number, to: number, width: number): Box {
  const [middle, half] = [(from + to) / 2, Math.abs(to - from) / 2]
  return {
    at: { f: at.f + along.f * middle, s: at.s + along.s * middle },
    half: { f: along.f ? half : width / 2, s: along.s ? half : width / 2 },
  }
}

function partsOf(plan: StairPlan): Part[] {
  const steps = plan.flights.flatMap((flight, order) =>
    flightTreads(flight).map(({ from, to, top }) => ({ ...boxAlong(flight.at, flight.along, from, to, plan.width), order, top })),
  )
  const landings = plan.landings.map(({ from, to, top }, i) => ({
    at: { f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 },
    half: { f: Math.abs(to.f - from.f) / 2, s: Math.abs(to.s - from.s) / 2 },
    order: i + 0.5,
    top,
  }))
  return [...steps, ...landings]
}

/**
 * Why a stair with landings cannot be built as it is, or null. The last three are asked of two landings or more: with one
 * nothing can come over or in front of anything else, and no stair from before v55 may turn red.
 */
export function ownProblem(plan: StairPlan): string | null {
  if (plan.tooFew) return STAIR_TOO_FEW
  if (plan.landings.length < 2) return null
  const parts = partsOf(plan)
  const under = (part: Part) => part.top - DEPTH
  // A flight and the landing it meets are left out: one steps from the one onto the other.
  const over = (low: Part, high: Part) => high.order - low.order > 0.6 && meet(low, high) && under(high) - low.top < HEADROOM
  if (parts.some((low) => parts.some((high) => over(low, high)))) return STAIR_NO_HEADROOM
  const [first, last] = [plan.flights[0], plan.flights[plan.flights.length - 1]]
  const length = (last.risers - 1) * last.going
  const beyond = boxAlong(last.at, last.along, length, length + STAIR_END_CLEAR, plan.width)
  if (holeIn(plan.outline, beyond)) return STAIR_HEAD_BLOCKED
  const before = boxAlong(first.at, first.along, -STAIR_END_CLEAR, 0, plan.width)
  if (parts.some((part) => under(part) < HEADROOM && meet(part, before))) return STAIR_FOOT_BLOCKED
  return null
}
