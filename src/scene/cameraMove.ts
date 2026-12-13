import { viewExtent, type HasExtent } from './viewExtent'

/** Which camera keys are held. Shift only boosts the moves. */
export interface HeldKeys {
  w: boolean
  a: boolean
  s: boolean
  d: boolean
  q: boolean
  e: boolean
  shift: boolean
}

export interface GroundVector {
  x: number
  z: number
}

const WALK_SPEED = 6
const CLIMB_SPEED = 3
const SHIFT_BOOST = 2.5
/** the orbit centre may rise this far above the top level's wall top */
const TOP_CLEARANCE = 3
/** below this, the view points almost straight down and its forward direction is noise */
const FLAT_VIEW = 0.1

/** how fast the orbit centre follows the active level up and down, per second */
export const LEVEL_FOLLOW_RATE = 8
/** the follow snaps to the level once this close, so it never creeps forever */
export const LEVEL_SETTLED = 1e-3

const boost = (keys: HeldKeys) => (keys.shift ? SHIFT_BOOST : 1)

/**
 * The camera's ground movement for one frame. Forward is the view direction on the ground;
 * a view looking straight down has none, so it falls back to the screen's up direction.
 * Diagonals are scaled to unit length, so they are no faster than straight moves.
 */
export function planarMove(keys: HeldKeys, viewForward: GroundVector, viewUp: GroundVector, delta: number): GroundVector {
  const useUp = Math.hypot(viewForward.x, viewForward.z) < FLAT_VIEW
  const source = useUp ? viewUp : viewForward
  const length = Math.hypot(source.x, source.z)
  if (length === 0) return { x: 0, z: 0 }
  const forward = { x: source.x / length, z: source.z / length }
  // Forward turned clockwise seen from above. Looking along -z this gives +x, which is screen-right.
  const right = { x: -forward.z, z: forward.x }

  const along = (keys.w ? 1 : 0) - (keys.s ? 1 : 0)
  const across = (keys.d ? 1 : 0) - (keys.a ? 1 : 0)
  const steer = Math.hypot(along, across)
  if (steer === 0) return { x: 0, z: 0 }
  const speed = (WALK_SPEED * boost(keys) * delta) / steer
  return {
    x: (forward.x * along + right.x * across) * speed,
    z: (forward.z * along + right.z * across) * speed,
  }
}

/** Metres up (E) or down (Q) for one frame. */
export function verticalMove(keys: HeldKeys, delta: number): number {
  const climb = (keys.e ? 1 : 0) - (keys.q ? 1 : 0)
  return climb * CLIMB_SPEED * boost(keys) * delta
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The orbit centre stays on the lot; v23: in a street, on the street's extent (SPEC v23 S3). */
export function clampTarget(doc: HasExtent, x: number, z: number): GroundVector {
  const box = viewExtent(doc)
  return { x: clamp(x, box.minX, box.maxX), z: clamp(z, box.minZ, box.maxZ) }
}

/**
 * The orbit centre's height is the level's floor plus the offset. It stays between the ground
 * and a little above the top of the stack; returns the offset that keeps it there.
 */
export function clampOffset(offset: number, levelBase: number, stackTop: number): number {
  const height = Math.min(stackTop + TOP_CLEARANCE, Math.max(0, levelBase + offset))
  return height - levelBase
}

/**
 * How far the orbit centre moves toward its level this frame. An exponential glide, which
 * is the same at any frame rate; within LEVEL_SETTLED it lands exactly.
 */
export function levelFollowStep(gap: number, delta: number): number {
  if (Math.abs(gap) <= LEVEL_SETTLED) return gap
  return gap * (1 - Math.exp(-LEVEL_FOLLOW_RATE * delta))
}
