// A stair's size, plan and footprint. The stair feature draws and edits it; slabs cut the footprint out of the
// level above. v12: straight, L (a quarter turn on a square landing), U (a half turn on a landing as wide as both
// flights) and spiral (round a post). v55 (SPEC v55 rules 1 to 6): any number of landings, `bends`, each a quarter or a half turn.
import { STAIR_MAX_RISE, STAIR_POST_RADIUS, STAIR_SPIRAL_STEP, STAIR_STEP_RULE, STAIR_TREAD, STAIR_WELL } from './constants'
import { outlineOf, type PlanRect } from './stairOutline'
import type { Side, Stair, StairBend, StairKind, Vec2 } from './types'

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

/** Whether its shape is its landings (SPEC v55 rule 2): a spiral keeps them unused, and a stair from before v55 has none. */
export const isBent = (stair: Pick<Stair, 'kind' | 'bends'>): stair is { bends: StairBend[] } => stair.kind !== 'spiral' && stair.bends !== undefined

/**
 * What the stair is: old stairs have no kind and are straight. v55: one with `bends` goes by its first landing, the
 * nearest of the names from before v55, which only the card still reads.
 */
export function stairKind(stair: Pick<Stair, 'kind' | 'bends'>): StairKind {
  if (!isBent(stair)) return stair.kind ?? 'straight'
  const [first] = stair.bends
  return first ? (first.half ? 'u' : 'l') : 'straight'
}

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

/** A landing, between two flights. */
export interface StairLanding {
  /** opposite corners of the landing's rectangle: beside the head of the flight before it, on the side it turns away from, and across */
  from: StairLocal
  to: StairLocal
  top: number
  /** v55: the way the stair turns on it, seen climbing, and whether it turns right round */
  turn: Side
  half: boolean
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
  /** v55: from the foot up; each lies between the flight of its own number and the next */
  landings: StairLanding[]
  spiral: StairSpiral | null
  /** everything it covers on plan, wound as the straight stair's footprint */
  outline: StairLocal[]
  /** the outline's edges where one arrives on the floor above; v55: with `bends` it may be a part of an edge */
  arrival: [StairLocal, StairLocal][]
  /** v55 (SPEC v55 rule 4): its landings ask for more steps than it has, so it is not drawn as they say */
  tooFew: boolean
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
export type StairShape = Pick<Stair, 'width' | 'kind' | 'turn' | 'split' | 'bends'> & { going: number | undefined }
type PlanInput = Stair | StairShape

/** The ways a flight can climb, each a quarter turn to the right of the one before it. */
const WAYS: readonly StairLocal[] = [local(1, 0), local(0, 1), local(-1, 0), local(0, -1)]

/**
 * v55 (SPEC v55 rule 4): these landings on a stair of this many risers: each keeps its own steps while the last flight has
 * STAIR_SPLIT_MIN left; then the flights below it give theirs up, the uppermost first, none going under that; where even
 * that is not enough the uppermost landings are left out.
 */
function fittedBends(bends: readonly StairBend[], risers: number): StairBend[] {
  const fitted = bends.slice(0, Math.max(0, Math.floor(risers / STAIR_SPLIT_MIN) - 1))
  let over = stepsOf(fitted) + STAIR_SPLIT_MIN - risers
  for (let i = fitted.length - 1; i >= 0 && over > 0; i--) {
    const given = Math.min(over, fitted[i].steps - STAIR_SPLIT_MIN)
    fitted[i] = { ...fitted[i], steps: fitted[i].steps - given }
    over -= given
  }
  return fitted
}

const stepsOf = (bends: readonly StairBend[]): number => bends.reduce((sum, bend) => sum + bend.steps, 0)

/**
 * v55: a stair's landings from the foot up, whatever it is stored as: none for a straight stair (or a spiral), a quarter
 * turn for an L, a half turn with nothing between its flights for a U, and `bends` as they are drawn at this height.
 */
export function stairBends(stair: PlanInput, height: number): StairBend[] {
  if (isBent(stair)) return fittedBends(stair.bends, stairRisers(height, stair.going))
  const kind = stairKind(stair)
  if (kind !== 'l' && kind !== 'u') return []
  const bend: StairBend = { steps: stairSplit(stair, height), turn: stair.turn ?? 'left' }
  return [kind === 'u' ? { ...bend, half: true, close: true } : bend]
}

/** v55 (SPEC v55 rule 2): the stair shaped by these landings and nothing else. A spiral stays one, and keeps them for later. */
export function withBends<T extends Pick<Stair, 'kind' | 'turn' | 'split' | 'bends'>>(stair: T, bends: StairBend[]): T {
  const next: T = { ...stair, bends }
  if (stair.kind === 'spiral') return next
  delete next.kind
  delete next.turn
  delete next.split
  return next
}

/** The middle of a flight's last edge, where the landing after it starts, or the floor it climbs to. */
const flightHead = ({ at, along, risers, going }: StairFlight): StairLocal => {
  const length = (risers - 1) * going
  return local(at.f + along.f * length, at.s + along.s * length)
}

/** Which of WAYS a flight climbs. */
const wayOf = ({ along }: StairFlight): number => WAYS.findIndex((way) => way.f === along.f && way.s === along.s)

/** The flights and the landings between them, one after the other from the foot. */
function climbOf(bends: readonly StairBend[], { risers, rise, tread, width, height }: { risers: number; rise: number; tread: number; width: number; height: number }) {
  const flights: StairFlight[] = []
  const landings: StairLanding[] = []
  const half = width / 2
  let at = local(0, 0)
  let way = 0
  let done = 0
  for (const bend of bends) {
    const along = WAYS[way]
    const flight: StairFlight = { at, along, risers: bend.steps, bottom: done * rise, top: (done + bend.steps) * rise, going: tread }
    flights.push(flight)
    done += bend.steps
    // The flight's treads end where the landing starts; the next flight's run, from the landing's side or its near edge.
    const edge = flightHead(flight)
    const quarter = bend.turn === 'right' ? 1 : 3
    const out = WAYS[(way + quarter) % 4]
    const well = bend.close ? 0 : STAIR_WELL
    const wide = bend.half ? half + well + width : half
    landings.push({
      from: local(edge.f - out.f * half, edge.s - out.s * half),
      to: local(edge.f + along.f * width + out.f * wide, edge.s + along.s * width + out.s * wide),
      top: done * rise,
      turn: bend.turn,
      half: bend.half === true,
    })
    at = bend.half
      ? local(edge.f + out.f * (well + width), edge.s + out.s * (well + width))
      : local(edge.f + along.f * half + out.f * half, edge.s + along.s * half + out.s * half)
    way = (way + (bend.half ? 2 : quarter)) % 4
  }
  flights.push({ at, along: WAYS[way], risers: risers - done, bottom: done * rise, top: height, going: tread })
  return { flights, landings }
}

/** The two ends of an edge this wide across a flight at `middle`, the climber's right first. */
function edgeAcross(flight: StairFlight, middle: StairLocal, width: number): [StairLocal, StairLocal] {
  const right = WAYS[(wayOf(flight) + 1) % 4]
  const half = width / 2
  return [local(middle.f + right.f * half, middle.s + right.s * half), local(middle.f - right.f * half, middle.s - right.s * half)]
}

/** v55 (SPEC v55 rules 5 and 6): the one ring round a stair's flights and landings, and the front edge of its last step up. */
function newOutline(flights: readonly StairFlight[], landings: readonly StairLanding[], width: number) {
  const last = flights[flights.length - 1]
  const arrival = [edgeAcross(last, flightHead(last), width)]
  if (landings.length === 0) {
    const [[right, left], [headRight, headLeft]] = [edgeAcross(last, last.at, width), arrival[0]]
    return { outline: [right, headRight, headLeft, left], arrival }
  }
  const parts = [
    ...landings.map(({ from, to }): PlanRect => [from, to]),
    ...flights.map((flight): PlanRect => [edgeAcross(flight, flight.at, width)[0], edgeAcross(flight, flightHead(flight), width)[1]]),
  ]
  return { outline: outlineOf(parts, local(0, width / 2)), arrival }
}

/**
 * The outline and arrival of an L or U stored as its kind, kept as before v55 to the last number and the order of its
 * corners: a (its first flight's length) and b (its second's), worked out turning right (+s) and mirrored for a left turn.
 */
function oldOutline(kind: 'l' | 'u', a: number, b: number, w: number, sign: 1 | -1) {
  const half = w / 2
  if (kind === 'l') {
    const ring = [local(0, half), local(a, half), local(a, half + b), local(a + w, half + b), local(a + w, -half), local(0, -half)]
    return oriented(ring, [[local(a, half + b), local(a + w, half + b)]], sign)
  }
  const ring = [local(0, -half), local(0, half), local(a - b, half), local(a - b, half + w), local(a + w, half + w), local(a + w, -half)]
  return oriented(ring, [[local(a - b, half), local(a - b, half + w)]], sign)
}

/**
 * The stair's flights, landings or spiral treads, and outline, for a level `height` (stairClimb) tall. A flight
 * with r risers has r - 1 treads; at a turn the landing takes the place of one tread. v25: the treads are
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
  const sign = turnSign(stair)
  const base = { kind, risers, rise, going: tread, width: w, landings: [], spiral: null, tooFew: false }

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

  const bends = stairBends(stair, height)
  const { flights, landings } = climbOf(bends, { risers, rise, tread, width: w, height })
  const tooFew = isBent(stair) && stair.bends.length > 0 && stepsOf(stair.bends) + STAIR_SPLIT_MIN > risers
  const shape = { ...base, flights, landings, tooFew }
  if (kind !== 'straight' && !isBent(stair)) {
    const [first, second] = flights
    return { ...shape, ...oldOutline(kind, (first.risers - 1) * tread, (second.risers - 1) * tread, w, sign) }
  }
  return { ...shape, ...newOutline(flights, landings, w) }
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

/**
 * v55 (SPEC v55 rule 9): `after` moved and turned so that the middle of its arrival edge, and the way it faces there, are
 * those of `before`; its foot is what gives. `height` is what `before` climbs, and `after` too unless `afterHeight` says
 * otherwise (its foot on a platform). A spiral has no such edge: `after` as it is.
 */
export function keepHead(before: Stair, after: Stair, height: number, afterHeight = height): Stair {
  const [from, to] = [headLocal(before, height), headLocal(after, afterHeight)]
  if (!from || !to) return after
  const dir = ((before.dir + from.way - to.way + 4) % 4) as Stair['dir']
  const head = stairPoint(before, from.at)
  const off = stairPoint({ at: { x: 0, z: 0 }, dir }, to.at)
  return { ...after, dir, at: { x: tidy(head.x - off.x), z: tidy(head.z - off.z) } }
}

/** To a millionth of a metre, as a stair's foot is stored; never -0. */
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6 + 0

/** The middle of the head's edge and the way the last flight climbs, in quarter turns to the right of the first. */
function headLocal(stair: Stair, height: number): { at: StairLocal; way: number } | null {
  const plan = stairPlan(stair, height)
  const last = plan.flights.at(-1)
  return last ? { at: flightHead(last), way: wayOf(last) } : null
}
