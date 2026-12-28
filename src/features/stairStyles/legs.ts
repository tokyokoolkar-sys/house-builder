// v55 (SPEC v55 rules 17 to 20): a railing as legs and joints, whatever it stands on: a leg is one run of handrail with what is
// under it, a joint the place where legs meet or one ends. What stands at a joint follows from what meets there (forms.ts).
import { clipToRect } from '../furniture/clashes'
import { areaOf } from '../stairs/stairPassage'
import { between, dot, plus, rightOf, wayTo, type P2 } from './parts'
import { WALL_PLATE, type StyleSizes } from './sizes'

/** A flight as a railing reads it: `at` the middle of its first step's front edge, lengths measured along it. */
export interface FlightShape {
  at: P2
  along: P2
  going: number
  rise: number
  /** its boards, one fewer than its steps up */
  treads: number
  bottom: number
}

export const flightLength = (flight: FlightShape): number => flight.treads * flight.going
/** the line over the steps' front edges, `x` metres along the flight */
export const nosingAt = (flight: FlightShape, x: number): number => flight.bottom + flight.rise + (x * flight.rise) / flight.going
/** what one stands on `x` metres along the flight: the floor or landing before it, a step, or the one after it */
export function stepAt(flight: FlightShape, x: number): number {
  const step = Math.floor(x / flight.going + 1e-6) + 1
  return flight.bottom + Math.min(flight.treads + 1, Math.max(0, step)) * flight.rise
}

export type Ground =
  /** the floor upstairs, or whatever a railing of its own stands on */
  | { kind: 'floor'; y: number }
  /** a landing's edge: the side under it is open down to the landing's underside */
  | { kind: 'landing'; y: number }
  /** a flight, `from` metres along it where the leg starts */
  | { kind: 'steps'; flight: FlightShape; from: number }

export interface Leg {
  /** the rail's middle on plan, from joint to joint: two points, more only round a curve */
  line: P2[]
  /** the rail's top at both ends */
  y: [number, number]
  on: Ground
  /** 'wall': the rail is held by brackets on the wall beside it, with nothing under it */
  held: 'open' | 'wall'
  /** which side falls away: 1 the right of the line, -1 its left */
  out: 1 | -1
  /** a held rail's brackets: metres along it, and from its middle to the wall's face */
  brackets?: { d: number; reach: number }[]
  /** a held rail's ends beside an opening: no wall to turn back to */
  bare?: { 0?: true; 1?: true }
  /**
   * Glass: where its pane begins at either end, metres in from it (less than 0: past it), when not by the joint there;
   * `sunk`: it stands in the board under it instead of hanging beside that. 'none': only the rail.
   */
  pane?: { 0?: number; 1?: number; sunk?: true } | 'none'
  /** whose part it is: a stair's own, or the railing's round its hole */
  owner: 'stair' | 'hole'
  /** round a hole beside a narrow stair's way out: the style as slim as at that stair's sides */
  sizes?: StyleSizes
}

/** the sizes of what stands along a leg */
export const sizesAlong = ({ owner, sizes }: Leg, of: (owner: Leg['owner']) => StyleSizes): StyleSizes => sizes ?? of(owner)

export interface End {
  leg: number
  end: 0 | 1
}

export interface Joint {
  /** 'meet': legs meet, or a style's post stands; 'end': the rail ends in the open; 'wall': it ends on a wall's face */
  kind: 'meet' | 'end' | 'wall'
  ends: End[]
  /** what it stands on, and how high that is */
  on: 'floor' | 'landing' | 'step'
  stand: number
  /** the floor upstairs, where a post on the last step carries the railing there too */
  floor?: number
  /** points on plan its post covers besides the rails that end in it */
  cover: P2[]
  /** 'wall': the way the wall's face runs */
  face?: P2
  owner: 'stair' | 'hole'
}

export interface Railing {
  legs: Leg[]
  joints: Joint[]
}

export function lengthOf(line: readonly P2[]): number {
  let sum = 0
  for (let i = 1; i < line.length; i++) sum += between(line[i - 1], line[i])
  return sum
}

/** The point `d` metres along a line and the way it runs there. */
export function along(line: readonly P2[], d: number): { at: P2; dir: P2 } {
  let left = d
  for (let i = 1; ; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const length = between(a, b)
    if (left <= length || i === line.length - 1) {
      const dir = wayTo(a, b)
      return { at: plus(a, dir, left), dir }
    }
    left -= length
  }
}

/**
 * How much thicker than on the level a sloped rail is, measured straight down. A post hides the end of one as thick as a level
 * one. Without posts the two run into each other, so they are as thick measured that way.
 */
export const steepOf = (leg: Leg, { post }: StyleSizes) => (post && leg.held === 'open' ? Math.hypot(1, (leg.y[1] - leg.y[0]) / lengthOf(leg.line)) : 1)

export interface EndView {
  at: P2
  /** the way from the joint into the leg */
  into: P2
  y: number
  /** metres the rail climbs for each into the leg */
  climb: number
  leg: Leg
}

export function endView({ legs }: Railing, { leg: index, end }: End): EndView {
  const leg = legs[index]
  const { line, y } = leg
  const climb = (y[1] - y[0]) / lengthOf(line)
  if (end === 0) return { at: line[0], into: wayTo(line[0], line[1]), y: y[0], climb, leg }
  const n = line.length
  return { at: line[n - 1], into: wayTo(line[n - 1], line[n - 2]), y: y[1], climb: -climb, leg }
}

/** the most a cut may run on for each metre across: past it (two legs nearly back on each other) both end square */
const SKEW_MAX = 6

/** How a leg going `dir` is cut where another leaves the same point: along the line halfway between the two (`into` both ways). */
export function mitre(dir: P2, intoOne: P2, intoOther: P2): number {
  const half = { x: intoOne.x + intoOther.x, z: intoOne.z + intoOther.z }
  const across = dot(half, rightOf(dir))
  // Straight on: nothing to halve, and the cut is square.
  if (Math.hypot(half.x, half.z) < 1e-6 || Math.abs(across) < 1e-9) return 0
  const skew = dot(half, dir) / across
  return Math.abs(skew) > SKEW_MAX ? 0 : skew
}

/** A line moved to its right, its corners kept sharp; `by`: how far, by piece. */
export function beside(line: readonly P2[], by: readonly number[], closed = false): P2[] {
  const count = line.length
  const way = (i: number) => wayTo(line[i], line[(i + 1) % count])
  return line.map((p, i) => {
    const before = i > 0 ? way(i - 1) : closed ? way(count - 1) : null
    const after = i < count - 1 ? way(i) : closed ? way(count - 1) : null
    const [one, two] = [rightOf(before ?? after!), rightOf(after ?? before!)]
    const [far, on] = [by[before ? (i + count - 1) % count : i], by[after ? i : i - 1]]
    const turn = one.x * two.z - one.z * two.x
    // Where two pieces moved differently far meet; two in one line do not.
    if (far !== on) return Math.abs(turn) < 0.05 ? plus(p, one, far) : { x: p.x + (far * two.z - on * one.z) / turn, z: p.z + (on * one.x - far * two.x) / turn }
    const sum = { x: one.x + two.x, z: one.z + two.z }
    const share = dot(sum, one)
    // Back on itself: no corner to keep.
    if (share < 0.05) return plus(p, one, far)
    return { x: p.x + (sum.x / share) * far, z: p.z + (sum.z / share) * far }
  })
}

/** A wall's body near the railing: its outline on plan and the heights it stands between. */
export interface WallBody {
  quad: P2[]
  bottom: number
  top: number
  /** its openings there, when it has any: their outlines, x metres along the quad's first side and z the height */
  holes?: P2[][]
}

/** What is fixed to a wall's face: half its width, and its heights where it is looked for from; `climb`: higher by that for each metre on. */
export interface Fixing {
  half: number
  low: number
  high: number
  climb: number
}

/** The plate at the end of this leg's rail, whose top is at `top` there; Plaster has none, only the rail itself. */
export function plateAt(leg: Leg, sizes: StyleSizes, top: number, climb: number): Fixing {
  const round = sizes.wall ? 0 : WALL_PLATE.round
  const wide = sizes.rail.width + 2 * round
  // At a stair's side it keeps to the band.
  return { half: (leg.owner === 'stair' ? Math.min(wide, sizes.band) : wide) / 2, low: top - sizes.rail.height * steepOf(leg, sizes) - round, high: top + round, climb }
}

/** it takes this much of a wall, so that one in the end of a wall has some of it under it, m */
const HOLD = 0.005
/** less than this over an opening only touches its edge, m² */
const NO_AREA = 1e-6

/** Whether any of it, its middle at `at` on a wall's face, lies over an opening: there is no wall to fix it to (SPEC v55 rule 19). */
function overOpening(walls: readonly WallBody[], at: P2, face: P2, dir: P2, { half, low, high }: Fixing): boolean {
  const right = rightOf(face)
  const held = plus(at, right, dot(right, dir) > 0 ? HOLD : -HOLD)
  const ends = [plus(held, face, -half), plus(held, face, half)]
  // Of every wall: an opening goes on across a joint into the next one, and each has its own piece of it.
  return walls.some(({ quad, holes }) => {
    if (!holes) return false
    const [start, end, other] = quad
    const [along, over] = [wayTo(start, end), wayTo(end, other)]
    const [xs, zs] = [along, over].map((way) => ends.map((p) => dot({ x: p.x - start.x, z: p.z - start.z }, way)))
    if (Math.max(...zs) < 0 || Math.min(...zs) > between(end, other)) return false
    const x0 = Math.min(...xs)
    return holes.some((hole) => areaOf(clipToRect(hole, { x0, x1: Math.max(...xs, x0 + HOLD), z0: low, z1: high })) > NO_AREA)
  })
}

/**
 * The first face of a wall met from `from` along `dir` within `reach` at this height, that this can be fixed to: how far, and the
 * way the face runs. A wall met at one of its openings is none, its far side either.
 */
export function wallAhead(walls: readonly WallBody[], from: P2, dir: P2, reach: number, y: number, fixing: Fixing): { d: number; face: P2 } | null {
  let best: { d: number; face: P2 } | null = null
  for (const { quad, bottom, top } of walls) {
    if (bottom > y || top < y) continue
    let first: { d: number; face: P2 } | null = null
    quad.forEach((a, i) => {
      const b = quad[(i + 1) % quad.length]
      const length = between(a, b)
      if (length < 1e-6) return
      const face = wayTo(a, b)
      const turn = dir.x * face.z - dir.z * face.x
      if (Math.abs(turn) < 0.05) return
      const off = { x: a.x - from.x, z: a.z - from.z }
      const d = (off.x * face.z - off.z * face.x) / turn
      const s = (off.x * dir.z - off.z * dir.x) / turn
      if (d < -1e-6 || d > reach || s < -1e-6 || s > length + 1e-6) return
      if (!first || d < first.d) first = { d, face }
    })
    const hit = first as { d: number; face: P2 } | null
    if (!hit || (best && hit.d >= best.d)) continue
    const up = fixing.climb * hit.d
    if (!overOpening(walls, plus(from, dir, hit.d), hit.face, dir, { ...fixing, low: fixing.low + up, high: fixing.high + up })) best = hit
  }
  return best
}
