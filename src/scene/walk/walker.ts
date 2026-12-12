// The walker (SPEC v14 rules 5 and 10): the person whose eyes the Walk camera is. Phase A gives the interface; the
// Walk track gives the behaviour. Everything here is pure: plain numbers in, plain numbers out, no three.js objects,
// so a step can be tested without a scene and run the same in every frame.
import type { HouseDoc, Vec2 } from '../../core/types'

/** Where the walker is and where it looks. */
export interface WalkState {
  /** the feet, world metres (x, z on the plan; y up) */
  position: { x: number; y: number; z: number }
  /** radians round the vertical, 0 looking towards -z (as a camera's yaw) */
  yaw: number
  /** radians up (+) or down (-); the Walk track keeps it within ±80° (rule 9) */
  pitch: number
  /** metres per second downward while falling (9.8 m/s², rule 10); 0 standing */
  falling: number
}

/** What the walker is told in one frame: the keys held, and how far the mouse (or the right half of a screen) looked. */
export interface WalkInput {
  forward: boolean
  back: boolean
  left: boolean
  right: boolean
  /** Shift: RUN_SPEED in place of WALK_SPEED */
  run: boolean
  /** radians to turn: dx round the vertical, dy up and down */
  look: { dx: number; dy: number }
}

/**
 * The house as the walker meets it, built once per doc (rule 10). The Walk track fills it: the wall bodies (curved
 * too, at their thickness and bottom/top) with their doors as gaps where the body fits through, columns and solid
 * shapes (never cuts), the surfaces the feet can stand on (the lot and sunken floors, platforms, slabs under rooms and
 * drawn floors, stair treads), and the lot's edge. Hidden objects are left out: they neither show nor stop.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by the Walk track
export interface WalkWorld {}

/** Track W: what the walker meets in this house. The stub knows nothing, so nothing stops the walker. */
export function walkWorld(doc: HouseDoc): WalkWorld {
  void doc
  return {}
}

/**
 * Track W: one frame of walking, `dt` seconds long. Turns by `input.look` (pitch held within ±80°), moves at
 * WALK_SPEED or RUN_SPEED along the yaw, slides along a wall it walks into, steps up at most STEP_UP onto the highest
 * surface under the feet, is stopped by higher ones and the lot's edge, and falls to the next surface down when there
 * is none within STEP_UP. A walker that starts inside a body is pushed to the nearest free point. Pure: a new state.
 * The stub stands still.
 */
export function walkStep(world: WalkWorld, state: WalkState, input: WalkInput, dt: number): WalkState {
  void world
  void input
  void dt
  return state
}

/**
 * Track W: where a click on the plan puts the walker (rule 9): its feet on the highest walkable surface under the
 * point, or null when the point is off the lot or inside a body. The stub stands it on the ground, looking along -z.
 */
export function standAt(world: WalkWorld, point: Vec2): WalkState | null {
  void world
  return { position: { x: point.x, y: 0, z: point.z }, yaw: 0, pitch: 0, falling: 0 }
}
