// What the Walk rig shares with the HUD (SPEC v14 rule 9): whether the walker stands yet (the hint shows until it
// does), whether the pointer is locked, and the touch stick's ring while a finger holds it.
import { create } from 'zustand'
import type { WalkState } from './walker'

/** A finger on the left half of the screen: where it went down and where it is now, in client pixels. */
export interface TouchStick {
  from: { x: number; y: number }
  at: { x: number; y: number }
}

export interface WalkShared {
  /** the walker, once a click has stood it somewhere; null while the hint shows */
  walker: WalkState | null
  locked: boolean
  /** true where the pointer cannot be locked: a left drag looks instead (Q22) */
  dragLook: boolean
  stick: TouchStick | null
}

export const START_WALK: WalkShared = { walker: null, locked: false, dragLook: false, stick: null }

export const useWalk = create<WalkShared>()(() => ({ ...START_WALK }))

/** how far (pixels) the stick's finger travels for a full step; also the ring's radius */
export const STICK_REACH = 48
/** below this share of the reach, the stick does not move that way */
const STICK_DEAD = 0.3

/** The keys the stick holds: its offset from where it went down, as a share of its reach. */
export function stickKeys(stick: TouchStick | null): { forward: boolean; back: boolean; left: boolean; right: boolean } {
  if (!stick) return { forward: false, back: false, left: false, right: false }
  const dx = (stick.at.x - stick.from.x) / STICK_REACH
  const dy = (stick.at.y - stick.from.y) / STICK_REACH
  const length = Math.hypot(dx, dy)
  const scale = length > 1 ? 1 / length : 1
  const [x, y] = [dx * scale, dy * scale]
  return { forward: y < -STICK_DEAD, back: y > STICK_DEAD, left: x < -STICK_DEAD, right: x > STICK_DEAD }
}
