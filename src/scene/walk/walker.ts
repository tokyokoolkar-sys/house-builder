// The walker (SPEC v14 rules 5, 9 and 10): the person whose eyes the Walk camera is. Everything here is pure: plain
// numbers in, plain numbers out, no three.js objects, so a step can be tested without a scene and runs the same in
// every frame.
import { RUN_SPEED, STEP_UP, WALK_SPEED, WALKER_HEIGHT, WALKER_RADIUS } from '../../core/constants'
import { lotHalf } from '../../core/lot'
import type { HouseDoc, Vec2 } from '../../core/types'
import { shared } from './cuts'
import { meetings, topUnder, type Solid } from './meets'
import { pushOut } from './plan'

/** Where the walker is and where it looks. */
export interface WalkState {
  /** the feet, world metres (x, z on the plan; y up) */
  position: { x: number; y: number; z: number }
  /** radians round the vertical, 0 looking towards -z (as a camera's yaw) */
  yaw: number
  /** radians up (+) or down (-), held within ±80° */
  pitch: number
  /** metres per second downward while falling (9.8 m/s², rule 10); 0 standing */
  falling: number
}

/** What the walker is told in one frame: the keys held, and how far the mouse (or a finger) looked. */
export interface WalkInput {
  forward: boolean
  back: boolean
  left: boolean
  right: boolean
  /** Shift: RUN_SPEED in place of WALK_SPEED */
  run: boolean
  /** pixels the pointer moved this frame: dx turns round the vertical, dy up and down (LOOK_PER_PIXEL each) */
  look: { dx: number; dy: number }
}

/**
 * The house as the walker meets it, built once per doc (rule 10): the bodies that stop it (wall bodies as drawn, parted
 * at doorways; columns; solid shapes; a spiral's post) and the surfaces the feet stand on (the lot and its sunken
 * floors, platforms and drawn floors, slabs under upper rooms, stair treads and landings). Hidden objects are left out.
 */
export interface WalkWorld {
  blockers: Solid[]
  surfaces: Solid[]
  /** v19: the lot's half-size each way, which the walker keeps inside */
  half: { x: number; z: number }
}

/** radians turned per pixel of pointer movement */
export const LOOK_PER_PIXEL = 0.0025
export const MAX_PITCH = (80 * Math.PI) / 180
const GRAVITY = 9.8
/** the longest frame stepped at once: a stalled tab must not throw the walker through a wall */
const MAX_DT = 0.1
/** a body this close to a height still counts as on it */
const FOOT_SLACK = 0.01
/** how many times a move is pushed out of what it ran into: enough for a corner */
const SLIDE_PASSES = 3
/** the most one sub-step moves: well under the body's radius, so no step carries it past a thin wall */
const SUB_STEP = WALKER_RADIUS / 2
/** standAt looks this far round a point inside a body, on a grid this fine */
const SEARCH_REACH = 2
const SEARCH_STEP = 0.05

const worlds = new WeakMap<HouseDoc, WalkWorld>()

/** What the walker meets in this house, worked out once per doc. */
export function walkWorld(doc: HouseDoc): WalkWorld {
  let world = worlds.get(doc)
  if (!world) {
    world = { ...meetings(doc), half: lotHalf(doc) }
    worlds.set(doc, world)
  }
  return world
}

/**
 * The highest surface top under (x, z) that is at most `below` (world metres), or -Infinity with none. With a radius,
 * under any part of a body that wide: a body stands on a ledge while any of it is over the ledge.
 */
export const heightAt = (world: WalkWorld, x: number, z: number, below: number, radius = 0): number =>
  topUnder(world.surfaces, { x, z }, below, radius)

const gaps = new WeakMap<Solid, Solid[]>()

/** The gaps under a part of a stair that are too low for a body: each from a ground up to the part, where it hangs over that ground. */
function lowUnder(world: WalkWorld, part: Solid): Solid[] {
  let found = gaps.get(part)
  if (!found) {
    const grounds = world.surfaces.filter((s) => s.top < part.bottom && s.top + WALKER_HEIGHT > part.bottom + 1e-9)
    found = grounds.flatMap((ground) => shared(part, ground).map((place) => ({ ...place, bottom: ground.top, top: part.bottom })))
    gaps.set(part, found)
  }
  return found
}

/**
 * What stops a body with its feet here: bodies in its height, and surfaces too high to step onto (a step too high is a wall).
 * v55 (SPEC v55 rule 13): a body keeps the height of the step behind it until all of it has left that step, and by then its
 * front is up to two steps up lower. So what a stair has that near over a head is asked for its headroom place by place, or
 * one could go up under a flight that climbs the same way and not come down.
 */
function stops(world: WalkWorld, feet: number): Solid[] {
  // A hair under it: what hangs exactly a body's height over the feet does not stop it, however the sum was rounded.
  const head = feet + WALKER_HEIGHT - 1e-9
  const low = feet + FOOT_SLACK
  return [
    ...world.blockers.filter((b) => b.bottom < head && b.top > low),
    ...world.surfaces.filter((s) => s.top > feet + STEP_UP + 1e-9 && s.bottom < head),
  ].flatMap((s) => (s.overItself && s.bottom >= head - 2 * STEP_UP ? lowUnder(world, s).filter((gap) => gap.bottom <= feet + STEP_UP + 1e-9) : [s]))
}

/** The deepest way out of whatever the body at p overlaps, or null when it is clear. */
function deepest(stoppers: readonly Solid[], p: Vec2): { x: number; z: number; depth: number } | null {
  let best: { x: number; z: number; depth: number } | null = null
  for (const stopper of stoppers) {
    const out = pushOut(stopper, p, WALKER_RADIUS)
    if (out && out.depth > 1e-9 && (!best || out.depth > best.depth)) best = out
  }
  return best
}

/** The move from `from` to `to`, with what runs into a body taken off and what runs along it kept. */
function slide(stoppers: readonly Solid[], from: Vec2, to: Vec2): Vec2 {
  let p = to
  for (let pass = 0; pass < SLIDE_PASSES; pass++) {
    const out = deepest(stoppers, p)
    if (!out) return p
    p = { x: p.x + out.x * (out.depth + 1e-6), z: p.z + out.z * (out.depth + 1e-6) }
  }
  // Still in something after the passes: stay put, unless the start was no better.
  return deepest(stoppers, p) && !deepest(stoppers, from) ? from : p
}

/** v inside a lot `half` wide that way, the body's radius in from its edge */
const onLot = (v: number, half: number) => Math.max(-(half - WALKER_RADIUS), Math.min(half - WALKER_RADIUS, v))

/**
 * One frame of walking, `dt` seconds long (at most 0.1; a non-finite one counts as 0), moved in sub-steps of at most
 * half the body's radius: turns by `input.look` (pitch held within ±80°), moves at
 * WALK_SPEED or RUN_SPEED along the yaw, slides along what it walks into, keeps inside the lot, steps up at most
 * STEP_UP onto the highest surface under the body and falls (9.8 m/s²) when there is none. Pure: a new state.
 */
export function walkStep(world: WalkWorld, state: WalkState, input: WalkInput, dt: number): WalkState {
  // A frame of no known length (NaN, a clock gone wrong) moves nothing, rather than poisoning the walker for good.
  const step = Number.isFinite(dt) ? Math.min(MAX_DT, Math.max(0, dt)) : 0
  const yaw = state.yaw - input.look.dx * LOOK_PER_PIXEL
  const pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, state.pitch - input.look.dy * LOOK_PER_PIXEL))
  let feet = state.position.y
  let { x, z } = state.position

  const ahead = (input.forward ? 1 : 0) - (input.back ? 1 : 0)
  const aside = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  if (ahead !== 0 || aside !== 0) {
    const length = Math.hypot(ahead, aside)
    const metres = ((input.run ? RUN_SPEED : WALK_SPEED) * step) / length
    // Yaw 0 looks along -z; right of that is +x.
    const dx = (-Math.sin(yaw) * ahead + Math.cos(yaw) * aside) * metres
    const dz = (-Math.cos(yaw) * ahead - Math.sin(yaw) * aside) * metres
    // In sub-steps shorter than half the body, each slid on its own: one long step could land past a thin wall,
    // and be pushed out on its far side.
    const stoppers = stops(world, feet)
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUB_STEP))
    for (let i = 0; i < parts; i++) {
      const moved = slide(stoppers, { x, z }, { x: x + dx / parts, z: z + dz / parts })
      x = moved.x
      z = moved.z
    }
  }
  x = onLot(x, world.half.x)
  z = onLot(z, world.half.z)

  let falling = state.falling
  const top = heightAt(world, x, z, feet + STEP_UP, WALKER_RADIUS)
  if (top === -Infinity || top >= feet - FOOT_SLACK) {
    if (top !== -Infinity) feet = top
    falling = 0
  } else {
    falling += GRAVITY * step
    feet = Math.max(top, feet - falling * step)
    if (feet === top) falling = 0
  }
  return { position: { x, y: feet, z }, yaw, pitch, falling }
}

/** Whether a body standing with its feet on `feet` at p overlaps nothing that stops it. */
const freeAt = (world: WalkWorld, p: Vec2, feet: number) => deepest(stops(world, feet), p) === null

/**
 * Where a click puts the walker (rule 9): its feet on the highest surface at the point that is at most `below`
 * (Infinity: the highest of all); a point inside a body is moved to the nearest free point, searched on a 0.05 m grid up
 * to 2 m round it. Null off the lot. The yaw is the caller's.
 */
export function standAt(world: WalkWorld, point: Vec2, below = Infinity): WalkState | null {
  const { half } = world
  if (Math.abs(point.x) > half.x || Math.abs(point.z) > half.z) return null
  const stand = (p: Vec2): WalkState | null => {
    const feet = heightAt(world, p.x, p.z, below)
    const y = feet === -Infinity ? 0 : feet
    return freeAt(world, p, y) ? { position: { x: p.x, y, z: p.z }, yaw: 0, pitch: 0, falling: 0 } : null
  }
  const start = { x: onLot(point.x, half.x), z: onLot(point.z, half.z) }
  const here = stand(start)
  if (here) return here
  const reach = Math.round(SEARCH_REACH / SEARCH_STEP)
  const around: Vec2[] = []
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      if ((i !== 0 || j !== 0) && Math.hypot(i, j) <= reach) around.push({ x: i * SEARCH_STEP, z: j * SEARCH_STEP })
    }
  }
  around.sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z))
  for (const offset of around) {
    const p = { x: start.x + offset.x, z: start.z + offset.z }
    if (Math.abs(p.x) > half.x - WALKER_RADIUS || Math.abs(p.z) > half.z - WALKER_RADIUS) continue
    const found = stand(p)
    if (found) return found
  }
  // Nowhere free near: stand where clicked, and let walking push it out.
  const feet = heightAt(world, start.x, start.z, below)
  return { position: { x: start.x, y: feet === -Infinity ? 0 : feet, z: start.z }, yaw: 0, pitch: 0, falling: 0 }
}
