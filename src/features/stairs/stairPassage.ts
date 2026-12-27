// v55 (SPEC v55 rules 7 and 34): where a wall that crosses a stair's outline is in nobody's way: one that hangs over the steps,
// or has an opening the whole stair goes through. Pure, tested.
import { STAIR_SPIRAL_STEP, STEP_UP, WALKER_HEIGHT, WALKER_RADIUS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { bottomOf, hangsOver, levelBase } from '../../core/levels'
import { archRise, glassFixed, openingShape, springing } from '../../core/openingShape'
import { stairDirection, stairPoint, type StairLocal, type StairPlan } from '../../core/stairs'
import type { HouseDoc, Opening, Stair, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { clipToRect } from '../furniture/clashes'
import { flightTreads, stairUndersides, TREAD_THICKNESS } from './stairGeometry'

const EPSILON = 1e-9
/** less of a part than this under a wall is none, m² */
const NO_AREA = 1e-6
/** the stair may reach this far past an opening's side, as far as a wall may reach into its outline */
const SIDE_SLACK = 0.01
/**
 * How far past the wall a step still counts, metres: the body meets the wall with its front, a radius before its middle, and
 * keeps the height of the highest step under any of it, a radius behind (walker.ts). Without it Walk stops on stairs allowed here.
 * A millimetre more: pushed back from the wall, the body stands a hair further off, on a step that begins just there.
 */
const BODY_REACH = 2 * WALKER_RADIUS + 0.001
/** how far beside a wall's face Walk looks for the floor a door opens onto (meets.ts) */
const FLOOR_PROBE = 0.1

/** A part of a stair: what it covers on plan, its walking surface, and how high its underside and its highest edge are at a point. */
interface Part {
  ring: StairLocal[]
  top: number
  under: (p: StairLocal) => number
  high: (p: StairLocal) => number
}

function partsOf(plan: StairPlan): Part[] {
  const half = plan.width / 2
  const undersides = stairUndersides(plan)
  const steps = plan.flights.flatMap((flight, i) => {
    const at = (along: number, side: number): StairLocal => ({
      f: flight.at.f + flight.along.f * along - flight.along.s * side,
      s: flight.at.s + flight.along.s * along + flight.along.f * side,
    })
    // The plates at its sides stand over its steps, up to the line through their front edges (flightProfile).
    const rise = (flight.top - flight.bottom) / flight.risers
    const high = (p: StairLocal) => flight.bottom + rise + (((p.f - flight.at.f) * flight.along.f + (p.s - flight.at.s) * flight.along.s) * rise) / flight.going
    return flightTreads(flight).map(({ from, to, top }): Part => ({ ring: [at(from, -half), at(to, -half), at(to, half), at(from, half)], top, under: undersides[i].height, high }))
  })
  const landings = plan.landings.map(({ top }, i): Part => {
    const { ring, height } = undersides[plan.flights.length + i]
    return { ring, top, under: height, high: () => top }
  })
  if (!plan.spiral) return [...steps, ...landings]
  const { post, radius, treads } = plan.spiral
  // Its wedges with their outer edge straight across the corners, and the post, which goes all the way up.
  const round = (r: number, angle: number): StairLocal => ({ f: r * Math.cos(angle), s: r * Math.sin(angle) })
  const reach = radius / Math.cos(STAIR_SPIRAL_STEP / 2)
  const wedges = treads.map(({ angle, top }): Part => ({
    ring: [{ f: 0, s: 0 }, round(reach, angle - STAIR_SPIRAL_STEP / 2), round(reach, angle + STAIR_SPIRAL_STEP / 2)],
    top,
    under: () => top - TREAD_THICKNESS,
    high: () => top,
  }))
  const corners = [0, 1, 2, 3].map((k) => round(post * Math.SQRT2, Math.PI / 4 + (k * Math.PI) / 2))
  return [...wedges, { ring: corners, top: Infinity, under: () => 0, high: () => Infinity }]
}

export const areaOf = (points: readonly Vec2[]): number =>
  Math.abs(points.reduce((sum, a, i) => sum + a.x * points[(i + 1) % points.length].z - points[(i + 1) % points.length].x * a.z, 0)) / 2

/** Metres over an opening's bottom where its head is, this far from its middle: an arch comes down to its sides. */
function headAt(opening: Opening, off: number): number {
  const rise = archRise(opening)
  if (rise === 0) return opening.height
  const radius = (opening.width ** 2 / 4 + rise * rise) / (2 * rise)
  return opening.height - radius + Math.sqrt(Math.max(0, radius * radius - off * off))
}

/**
 * v55 (SPEC v55 rule 7): what a wall that crosses a stair's outline is to it. 'free': a walker on the stair passes: the wall's
 * underside is WALKER_HEIGHT or more over the highest step under it or within BODY_REACH of it, and over the floor one arrives on
 * where the head is that near; or one of its openings leaves the whole width of the stair free there, starts no higher than the
 * stair does there and is that high. 'low': no part of the stair
 * meets the wall, only the headroom is missing; handrails are not asked. 'meets': anything else, and every curved wall.
 */
export function wallOverStair(doc: HouseDoc, stair: Stair, plan: StairPlan, wall: Wall): 'free' | 'low' | 'meets' {
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  if (wall.bulge !== 0 || length < EPSILON) return 'meets'
  const along = { x: (wall.b.x - wall.a.x) / length, z: (wall.b.z - wall.a.z) / length }
  // The wall's own frame, x along it from its start and z towards its left face, and back from there to the stair's.
  const toWall = (p: StairLocal): Vec2 => {
    const { x, z } = stairPoint(stair, p)
    const [dx, dz] = [x - wall.a.x, z - wall.a.z]
    return { x: dx * along.x + dz * along.z, z: dx * along.z - dz * along.x }
  }
  const climb = stairDirection(stair.dir)
  const toStair = (p: Vec2): StairLocal => {
    const [dx, dz] = [wall.a.x + along.x * p.x + along.z * p.z - stair.at.x, wall.a.z + along.z * p.x - along.x * p.z - stair.at.z]
    return { f: dx * climb.x + dz * climb.z, s: dz * climb.x - dx * climb.z }
  }
  const { left, right } = wallSides(wall)
  // A corner carries its body on past its end by up to half its thickness.
  const more = (left + right) / 2
  const body = { x0: -more, x1: length + more, z0: -right, z1: left }
  const wide = { x0: body.x0 - BODY_REACH, x1: body.x1 + BODY_REACH, z0: body.z0 - BODY_REACH, z1: body.z1 + BODY_REACH }
  // The wall's underside, in metres over the stair's bottom.
  const level = levelBase(doc, wall.levelId) - levelBase(doc, stair.levelId) - bottomOf(stair)
  const floor = level + bottomOf(wall)

  // The highest step a walker has under it at the wall; the stair's own highest and lowest part in it, and how far along it they go.
  let step = -Infinity
  let [low, high, from, to] = [Infinity, -Infinity, Infinity, -Infinity]
  const parts = partsOf(plan).map((part) => ({ ...part, plan: part.ring.map(toWall) }))
  for (const part of parts) {
    const ring = part.plan
    if (areaOf(clipToRect(ring, wide)) > NO_AREA) step = Math.max(step, part.top)
    const within = clipToRect(ring, body)
    if (areaOf(within) <= NO_AREA) continue
    for (const p of within) {
      const at = toStair(p)
      ;[low, high, from, to] = [Math.min(low, part.under(at)), Math.max(high, part.high(at)), Math.min(from, p.x), Math.max(to, p.x)]
    }
  }
  if (high === -Infinity) return 'meets'
  // Onto that floor it is one riser more, and from it a body keeps its height until all of it is on the steps.
  if (plan.arrival.some((edge) => clipToRect(edge.map(toWall), wide).length > 0)) step = Math.max(step, plan.risers * plan.rise)
  if (floor - step >= WALKER_HEIGHT - EPSILON) return 'free'

  // The openings the stair goes through, whether or not one can walk there.
  const through = Object.values(doc.openings).filter((opening) => {
    if (opening.wallId !== wall.id || openingShape(opening) === 'round' || glassFixed(opening)) return false
    const [first, last] = [from - opening.offset, to - opening.offset]
    const bottom = floor + opening.sill
    const beside = Math.max(-first, last) <= opening.width / 2 + SIDE_SLACK
    return beside && bottom <= low + EPSILON && bottom + headAt(opening, Math.min(opening.width / 2, Math.max(-first, last))) >= high - EPSILON
  })
  // Walk takes a door for one only where, beside its middle, a floor or a step lies at most a step under its bottom.
  const reached = (opening: Opening) => {
    const bottom = floor + opening.sill
    if (bottom - level <= STEP_UP + EPSILON) return true
    const beside = [left + FLOOR_PROBE, -(right + FLOOR_PROBE)].map((z): Vec2 => ({ x: opening.offset, z }))
    return parts.some((part) => Math.abs(bottom - part.top) <= STEP_UP + EPSILON && beside.some((p) => pointInPolygon(p, part.plan)))
  }
  // It takes a wall that hangs over its own floor for whole, doors and all, and an arch to where its sides end.
  const walked = (opening: Opening) =>
    !hangsOver(doc, wall, wall.levelId) && reached(opening) && floor + opening.sill + springing(opening) - step >= WALKER_HEIGHT - EPSILON
  if (through.some(walked)) return 'free'
  return through.length > 0 || floor >= high - EPSILON ? 'low' : 'meets'
}
