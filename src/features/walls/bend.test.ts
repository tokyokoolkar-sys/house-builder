import { describe, expect, it } from 'vitest'
import { bendLabel, bulgeUnder } from './bend'
import { at, wall } from './testDocs'

// Eastward: its left, and so a positive bulge, is towards -z.
const east = wall('e', [0, 0, 4, 0])

describe('bulgeUnder', () => {
  it("is the pointer's distance from the chord's middle along the left normal, in 0.25 m steps", () => {
    expect(bulgeUnder(east, at(2, -1.05))).toBe(1)
    expect(bulgeUnder(east, at(2, 0.7))).toBe(-0.75)
    // Where along the wall the pointer is does not matter.
    expect(bulgeUnder(east, at(9, -1.05))).toBe(1)
  })

  it('is straight within 0.125 m of the chord', () => {
    expect(bulgeUnder(east, at(2, -0.125))).toBe(0)
    expect(bulgeUnder(east, at(2, 0.1))).toBe(0)
    expect(bulgeUnder(east, at(2, -0.13))).toBe(0.25)
    expect(bulgeUnder(east, at(2, 0.13))).toBe(-0.25)
  })

  it('stops at a half circle, whatever the chord', () => {
    expect(bulgeUnder(east, at(2, -9))).toBe(2)
    expect(bulgeUnder(east, at(2, 9))).toBe(-2)
    expect(bulgeUnder(wall('d', [0, 0, 1, 1]), at(9, -9))).toBeCloseTo(Math.SQRT2 / 2)
  })
})

describe('bendLabel', () => {
  it('gives the arc length and the bow', () => {
    expect(bendLabel({ ...east, bulge: -2 })).toBe('2.00 m · 6.28 m long')
    expect(bendLabel({ ...east, bulge: 0.75 })).toBe('0.75 m · 4.37 m long')
    expect(bendLabel(east)).toBe('0.00 m · 4.00 m long')
  })
})
