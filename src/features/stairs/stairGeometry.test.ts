import { describe, expect, it } from 'vitest'
import { stringerProfile, treadSpans } from './stairGeometry'

// A 3 m level: 17 risers of 3/17 m, 16 treads of 0.28 m, 4.48 m long.
const RISE = 3 / 17

describe('treadSpans', () => {
  it('has one tread fewer than risers, each 0.28 m along and one rise above the last', () => {
    const treads = treadSpans(3)

    expect(treads).toHaveLength(16)
    expect(treads[0].from).toBe(0)
    expect(treads[0].to).toBeCloseTo(0.28, 9)
    expect(treads[0].top).toBeCloseTo(RISE, 9)
    expect(treads[1].from).toBeCloseTo(0.28, 9)
    expect(treads[1].top).toBeCloseTo(2 * RISE, 9)
  })

  it('stops one rise under the floor above', () => {
    const last = treadSpans(3)[15]

    expect(last.to).toBeCloseTo(4.48, 9)
    expect(last.top).toBeCloseTo(3 - RISE, 9)
  })
})

describe('stringerProfile', () => {
  const profile = stringerProfile(3)
  const [foot, heel, under, head, nose] = profile

  it('starts on the floor and ends at the full height over the head', () => {
    expect(profile).toHaveLength(5)
    expect(foot).toEqual({ along: 0, up: 0 })
    expect(heel.up).toBe(0)
    expect(head.along).toBeCloseTo(4.48, 9)
    expect(head.up).toBeCloseTo(3, 9)
    expect(under.along).toBeCloseTo(4.48, 9)
    expect(nose.along).toBe(0)
  })

  it('has every tread nosing on its top edge', () => {
    const slope = (head.up - nose.up) / (head.along - nose.along)
    for (const tread of treadSpans(3)) expect(nose.up + slope * tread.from).toBeCloseTo(tread.top, 9)
  })

  it('is 0.25 m deep, measured square to the rail, and never goes under the floor', () => {
    const run = { along: head.along - nose.along, up: head.up - nose.up }
    // Distance of the lower edge's end from the top edge's line.
    const depth = Math.abs(run.along * (under.up - nose.up) - run.up * (under.along - nose.along)) / Math.hypot(run.along, run.up)

    expect(depth).toBeCloseTo(0.25, 9)
    expect(Math.min(...profile.map((p) => p.up))).toBe(0)
    expect(heel.along).toBeGreaterThan(0)
  })
})
