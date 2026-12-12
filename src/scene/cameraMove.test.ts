import { describe, expect, it } from 'vitest'
import { LOT_DEFAULT } from '../core/constants'
import {
  clampOffset,
  clampTarget,
  levelFollowStep,
  LEVEL_FOLLOW_RATE,
  planarMove,
  verticalMove,
  type HeldKeys,
} from './cameraMove'

const LOT_HALF = LOT_DEFAULT / 2
const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const none: HeldKeys = { w: false, a: false, s: false, d: false, q: false, e: false, shift: false }
const keys = (on: Partial<HeldKeys>): HeldKeys => ({ ...none, ...on })

// A camera looking along -z: forward is (0, -1) on the ground, screen-up points the same way.
const lookingAlongMinusZ = { x: 0, z: -1 }
const screenUp = { x: 0, z: -1 }
const FRAME = 1 / 60

describe('planarMove', () => {
  it('moves W forward along the view at 6 m/s', () => {
    const move = planarMove(keys({ w: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move.x).toBeCloseTo(0, 9)
    expect(move.z).toBeCloseTo(-6, 9)
  })

  it('moves S back, the opposite of W', () => {
    const move = planarMove(keys({ s: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move.z).toBeCloseTo(6, 9)
  })

  it('moves D toward screen-right when looking along -z', () => {
    const move = planarMove(keys({ d: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move.x).toBeCloseTo(6, 9)
    expect(move.z).toBeCloseTo(0, 9)
  })

  it('moves A toward screen-left when looking along -z', () => {
    const move = planarMove(keys({ a: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move.x).toBeCloseTo(-6, 9)
  })

  it('turns with the view: D is still screen-right when looking along +x', () => {
    // Looking along +x, screen-right is +z (forward × up).
    const move = planarMove(keys({ d: true }), { x: 1, z: 0 }, { x: 1, z: 0 }, 1)
    expect(move.x).toBeCloseTo(0, 9)
    expect(move.z).toBeCloseTo(6, 9)
  })

  it('uses the screen up direction when looking straight down', () => {
    // Forward on the ground is zero, so W follows the screen's up direction instead.
    const move = planarMove(keys({ w: true }), { x: 0, z: 0 }, { x: 1, z: 0 }, 1)
    expect(move.x).toBeCloseTo(6, 9)
    expect(move.z).toBeCloseTo(0, 9)
  })

  it('scales a diagonal to the same speed as a straight move', () => {
    const move = planarMove(keys({ w: true, d: true }), lookingAlongMinusZ, screenUp, 1)
    expect(Math.hypot(move.x, move.z)).toBeCloseTo(6, 9)
    expect(move.x).toBeCloseTo(move.z * -1, 9)
  })

  it('moves 2.5 times as far with Shift', () => {
    const move = planarMove(keys({ w: true, shift: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move.z).toBeCloseTo(-15, 9)
  })

  it('cancels out when opposite keys are held', () => {
    const move = planarMove(keys({ w: true, s: true }), lookingAlongMinusZ, screenUp, 1)
    expect(move).toEqual({ x: 0, z: 0 })
  })

  it('moves nothing when no key is held', () => {
    expect(planarMove(none, lookingAlongMinusZ, screenUp, 1)).toEqual({ x: 0, z: 0 })
  })

  it('scales with the frame time', () => {
    const move = planarMove(keys({ w: true }), lookingAlongMinusZ, screenUp, FRAME)
    expect(move.z).toBeCloseTo(-6 * FRAME, 9)
  })
})

describe('verticalMove', () => {
  it('raises the camera at 3 m/s with E', () => {
    expect(verticalMove(keys({ e: true }), 1)).toBeCloseTo(3, 9)
  })

  it('lowers the camera at 3 m/s with Q', () => {
    expect(verticalMove(keys({ q: true }), 1)).toBeCloseTo(-3, 9)
  })

  it('is 2.5 times faster with Shift', () => {
    expect(verticalMove(keys({ e: true, shift: true }), 1)).toBeCloseTo(7.5, 9)
  })

  it('stays still when E and Q are both held', () => {
    expect(verticalMove(keys({ e: true, q: true }), 1)).toBe(0)
  })
})

describe('clampTarget', () => {
  it('leaves a point on the lot alone', () => {
    expect(clampTarget(LOT24, 3, -4)).toEqual({ x: 3, z: -4 })
  })

  it('stops the target at the lot edge on each axis', () => {
    expect(clampTarget(LOT24, LOT_HALF + 5, -LOT_HALF - 1)).toEqual({ x: LOT_HALF, z: -LOT_HALF })
  })
})

describe('clampOffset', () => {
  it('keeps an offset that stays in range', () => {
    expect(clampOffset(1, 0, 3)).toBe(1)
  })

  it('stops the orbit centre at the ground', () => {
    // A level floor at 3.2 m; an offset of -10 would put the centre at -6.8 m, so it stops at 0.
    expect(clampOffset(-10, 3.2, 6)).toBeCloseTo(-3.2, 9)
  })

  it('stops the orbit centre 3 m above the top of the stack', () => {
    expect(clampOffset(50, 0, 6)).toBe(9)
  })
})

describe('levelFollowStep', () => {
  it('closes a gap exponentially at 8 per second', () => {
    const step = levelFollowStep(2, 0.1)
    expect(2 - step).toBeCloseTo(2 * Math.exp(-LEVEL_FOLLOW_RATE * 0.1), 9)
  })

  it('lands exactly on the level once within 1e-3', () => {
    expect(levelFollowStep(5e-4, FRAME)).toBe(5e-4)
  })

  it('moves the same total over one second at any frame rate', () => {
    let gap = 3
    for (let i = 0; i < 60; i += 1) gap -= levelFollowStep(gap, FRAME)
    let coarse = 3
    for (let i = 0; i < 10; i += 1) coarse -= levelFollowStep(coarse, 0.1)
    expect(gap).toBeCloseTo(coarse, 9)
  })
})
