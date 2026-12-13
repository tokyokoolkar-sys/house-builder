// A stair's size, plan and footprint. The stair feature draws and edits it; slabs cut the footprint out of the
// level above. v12: straight, L (a quarter turn on a square landing), U (a half turn on a landing as wide as both
// flights) and spiral (round a post).
import { STAIR_MAX_RISE, STAIR_POST_RADIUS, STAIR_SPIRAL_STEP, STAIR_STEP_RULE, STAIR_TREAD } from './constants'
import type { Stair, StairKind, Vec2 } from './types'

/** The unit step for each dir: 0 = +x, 1 = +z, 2 = -x, 3 = -z. */
export function stairDirection(dir: Stair['dir']): Vec2 {
  return [
    { x: 1, z: 0 },
    { x: 0, z: 1 },
    { x: -1, z: 0 },
    { x: 0, z: -1 },
  ][dir]
}

/** v25 (SPEC V20): the tallest step a going allows, so rise and going keep to the step rule: 0.205 at 0.23, 0.17 at 0.30. */
export const stairMaxRise = (going: number): number => Math.round(((STAIR_STEP_RULE - going) / 2) * 1e4) / 1e4

/**
 * Risers needed so no step is taller than STAIR_MAX_RISE: 17 for a 3 m level. v25: with a going, no taller than its
 * stairMaxRise; with none, exactly as before (STAIR_MAX_RISE, not the step rule's 0.18 worked out again).
 */
export const stairRisers = (height: number, going?: number): number =>
  going === undefined ? Math.ceil(height / STAIR_MAX_RISE - 1e-9) : Math.ceil(height / stairMaxRise(going) - 1e-9)

/** Each step's rise: the level height shared equally between the risers. */
export const stairRise = (height: number, going?: number): number => height / stairRisers(height, going)

/** The top riser lands on the floor above, so there is one tread fewer than risers: 4.48 m for 3 m. */
export const stairLength = (height: number, going?: number): number => (stairRisers(height, going) - 1) * (going ?? STAIR_TREAD)

/** The fewest risers either flight of an L or U stair may have. */
export const STAIR_SPLIT_MIN = 2

/** What the stair is: old stairs have no kind and are straight. */
export const stairKind = (stair: Pick<Stair, 'kind'>): StairKind => stair.kind ?? 'straight'

/** +1 when the stair turns right (seen climbing), -1 for left, the default. */
const turnSign = (stair: Pick<Stair, 'turn'>): 1 | -1 => (stair.turn === 'right' ? 1 : -1)

/** The range the card's "Landing after" offers: 2 to risers - 2 (both ends the same when the stair is too short). */
export function stairSplitRange(height: number, going?: number): { min: number; max: number } {
  const risers = stairRisers(height, going)
  return { min: STAIR_SPLIT_MIN, max: Math.max(STAIR_SPLIT_MIN, risers - STAIR_SPLIT_MIN) }
}

/** The risers of an L or U stair before its landing: its own split, or half of them rounded down, kept in range. */
export function stairSplit(stair: Pick<Stair, 'split' | 'going'>, height: number): number {
  const { min, max } = stairSplitRange(height, stair.going)
  const split = stair.split ?? Math.floor(stairRisers(height, stair.going) / 2)
  return Math.min(max, Math.max(min, Math.round(split)))
}

/**
 * Plan points are measured from the stair's `at`: `f` the way it climbs (dir), `s` across, positive to the right of
 * someone climbing. Every kind is worked out there and turned into the house by stairPoint.
 */
export interface StairLocal {
  f: number
  s: number
}

/** One straight run of steps. */
export interface StairFlight {
  /** the middle of its first step's front edge */
  at: StairLocal
  /** the way it climbs, a unit step in f or s */
  along: StairLocal
  risers: number
  /** the height of its foot, from the level's floor */
  bottom: number
  /** the height its last riser climbs to */
  top: number
  /** v25: each tread's depth along the climb, the stair's going */
  going: number
}

export interface StairLanding {
  /** opposite corners of the landing's rectangle */
  from: StairLocal
  to: StairLocal
  top: number
}

export interface StairSpiral {
  /** the post's radius and the treads' outer radius; the post stands at `at` */
  post: number
  radius: number
  /** each tread's middle, in radians from +f towards +s, and its walking surface */
  treads: { angle: number; top: number }[]
}

export interface StairPlan {
  kind: StairKind
  risers: number
  rise: number
  /** v25: its flights' tread depth (STAIR_TREAD for a stair with none, and always for a spiral, which ignores it) */
  going: number
  /** v25: its flights' width, as the stair's */
  width: number
  flights: StairFlight[]
  landing: StairLanding | null
  spiral: StairSpiral | null
  /** everything it covers on plan, wound as the straight stair's footprint */
  outline: StairLocal[]
  /** the outline's edges where one arrives on the floor above */
  arrival: [StairLocal, StairLocal][]
}

const local = (f: number, s: number): StairLocal => ({ f, s })

/** Twice the signed area in f, s; the straight footprint's is negative. */
const twiceArea = (ring: readonly StairLocal[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]
    return sum + p.f * q.s - q.f * p.s
  }, 0)

/** Mirrored across the climb for a left turn, and wound as every footprint is. */
function oriented(ring: StairLocal[], arrival: [StairLocal, StairLocal][], sign: 1 | -1) {
  const flip = (p: StairLocal) => local(p.f, p.s * sign + 0)
  let outline = ring.map(flip)
  // No repeated corners: an edge without length would hold no railing and confuse the slab cut.
  outline = outline.filter((p, i) => {
    const q = outline[(i + 1) % outline.length]
    return Math.abs(p.f - q.f) > 1e-9 || Math.abs(p.s - q.s) > 1e-9
  })
  if (twiceArea(outline) > 0) outline.reverse()
  return { outline, arrival: arrival.map(([a, b]): [StairLocal, StairLocal] => [flip(a), flip(b)]) }
}

/** The 24 sides round a spiral: drawn outside the circle, so the hole holds the treads' outer edges whole. */
const SPIRAL_SIDES = 24

/**
 * What a plan is built from, v25: a whole stair, or a shape that names its going outright (undefined for none), so a
 * caller that forgets the going does not type-check.
 */
export type StairShape = Pick<Stair, 'width' | 'kind' | 'turn' | 'split'> & { going: number | undefined }
type PlanInput = Stair | StairShape

/**
 * The stair's flights, landing or spiral treads, and outline, for a level `height` (stairClimb) tall. A flight
 * with r risers has r - 1 treads; at an L or U's turn the landing takes the place of one tread. v25: the treads are
 * the stair's going deep, and its risers follow from it (SPEC V20); a spiral ignores it (V22).
 */
export function stairPlan(stair: PlanInput, height: number): StairPlan {
  const kind = stairKind(stair)
  // A spiral keeps its 30° wedges and today's risers, whatever going it holds.
  const going = kind === 'spiral' ? undefined : stair.going
  const tread = going ?? STAIR_TREAD
  const risers = stairRisers(height, going)
  const rise = stairRise(height, going)
  const w = stair.width
  const half = w / 2
  const sign = turnSign(stair)
  const base = { kind, risers, rise, going: tread, width: w, landing: null, spiral: null }

  if (kind === 'spiral') {
    const radius = STAIR_POST_RADIUS + w
    const treads = Array.from({ length: risers - 1 }, (_, k) => ({ angle: sign * k * STAIR_SPIRAL_STEP, top: (k + 1) * rise }))
    // Corners every 15°, so each tread's 30° holds exactly two sides.
    const corner = radius / Math.cos(Math.PI / SPIRAL_SIDES)
    const at = (angle: number) => local(corner * Math.cos(angle), corner * Math.sin(angle) + 0)
    const outline = Array.from({ length: SPIRAL_SIDES }, (_, j) => at((-j * 2 * Math.PI) / SPIRAL_SIDES))
    const last = treads.at(-1)?.angle ?? 0
    const edges = [-1, 0].map((k): [StairLocal, StairLocal] => [
      at(last + (k * STAIR_SPIRAL_STEP) / 2),
      at(last + ((k + 1) * STAIR_SPIRAL_STEP) / 2),
    ])
    return { ...base, flights: [], spiral: { post: STAIR_POST_RADIUS, radius, treads }, outline, arrival: edges }
  }

  if (kind === 'straight') {
    const length = stairLength(height, going)
    return {
      ...base,
      flights: [{ at: local(0, 0), along: local(1, 0), risers, bottom: 0, top: height, going: tread }],
      outline: [local(0, half), local(length, half), local(length, -half), local(0, -half)],
      arrival: [[local(length, half), local(length, -half)]],
    }
  }

  const split = stairSplit({ split: stair.split, going }, height)
  // The first flight's treads end where the landing starts; the second flight's run, from the landing's side.
  const a = (split - 1) * tread
  const b = (risers - split - 1) * tread
  const landingTop = split * rise
  const first: StairFlight = { at: local(0, 0), along: local(1, 0), risers: split, bottom: 0, top: landingTop, going: tread }
  // Worked out turning right (+s) and mirrored for a left turn.
  const shape =
    kind === 'l'
      ? {
          second: { at: local(a + half, half), along: local(0, 1) },
          landing: [local(a, -half), local(a + w, half)],
          ring: [local(0, half), local(a, half), local(a, half + b), local(a + w, half + b), local(a + w, -half), local(0, -half)],
          arrival: [[local(a, half + b), local(a + w, half + b)]] as [StairLocal, StairLocal][],
        }
      : {
          second: { at: local(a, w), along: local(-1, 0) },
          landing: [local(a, -half), local(a + w, half + w)],
          ring: [local(0, -half), local(0, half), local(a - b, half), local(a - b, half + w), local(a + w, half + w), local(a + w, -half)],
          arrival: [[local(a - b, half), local(a - b, half + w)]] as [StairLocal, StairLocal][],
        }
  const flip = (p: StairLocal) => local(p.f, p.s * sign + 0)
  const { outline, arrival } = oriented(shape.ring, shape.arrival, sign)
  const second: StairFlight = {
    at: flip(shape.second.at),
    along: flip(shape.second.along),
    risers: risers - split,
    bottom: landingTop,
    top: height,
    going: tread,
  }
  const [from, to] = shape.landing.map(flip)
  return { ...base, flights: [first, second], landing: { from, to, top: landingTop }, outline, arrival }
}

/** A plan point in the house. */
export function stairPoint(stair: Pick<Stair, 'at' | 'dir'>, { f, s }: StairLocal): Vec2 {
  const along = stairDirection(stair.dir)
  // Right of the climb direction, seen from above with x east and z south.
  const right = { x: -along.z, z: along.x }
  return { x: stair.at.x + along.x * f + right.x * s, z: stair.at.z + along.z * f + right.z * s }
}

/**
 * The stair's plan outline. A straight one is foot-right, head-right, head-left, foot-left, where right is to the
 * right of someone climbing it; every kind and dir winds that same way. The slab above loses exactly this.
 */
export function stairFootprint(stair: Pick<Stair, 'at' | 'dir'> & PlanInput, height: number): Vec2[] {
  return stairPlan(stair, height).outline.map((p) => stairPoint(stair, p))
}

/** The footprint's edges where one steps off onto the floor above, in the house. */
export function stairArrival(stair: Pick<Stair, 'at' | 'dir'> & PlanInput, height: number): [Vec2, Vec2][] {
  return stairPlan(stair, height).arrival.map(([a, b]) => [stairPoint(stair, a), stairPoint(stair, b)])
}
