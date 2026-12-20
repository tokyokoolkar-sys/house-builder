// A dragged bend lands on the smooth bend in reach (SPEC v11 rule 7).
import { describe, expect, it } from 'vitest'
import { bendUnder, smoothCatch } from './drawing'
import { wallMidpoint } from './wallMath'
import { wallSmoothBends } from './smooth'
import { docWith } from './testDocs'

// The corner from smooth.test.ts: a wall running up into the curve wall, and one running on from it.
const corner = () =>
  docWith({ up: [-3, 3, -3, 5], top: [-2, 6, 2, 6], curve: [-3, 5, -2, 6] })

describe('smoothCatch', () => {
  it('takes the smooth bend when the drag is within reach of it', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    expect(smoothCatch(wall, doc, smooth + 0.01, 0.03, true)).toBe(smooth)
  })

  it('keeps the raw bend outside reach', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    expect(smoothCatch(wall, doc, smooth + 0.1, 0.03, true)).toBeNull()
  })

  it('keeps the raw bend with object snapping off (Ctrl, or the switch)', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    expect(smoothCatch(wall, doc, smooth + 0.01, 0.03, false)).toBeNull()
  })

  it('has nothing to catch for a wall with no neighbour to follow', () => {
    const doc = docWith({ curve: [-3, 5, -2, 6] })
    expect(smoothCatch(doc.walls.curve, doc, 0.1, 0.03, true)).toBeNull()
  })
})

describe('bendUnder', () => {
  // The curve is one grid square across, between two walls it can leave and join smoothly: its smooth bend (0.29 m)
  // is off the 25 cm steps, 4 cm from the nearest.
  it('lands on the smooth bend with the pointer on it, though the step it falls in is farther than reach (zoomed in)', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    expect(Math.abs(smooth - 0.25)).toBeGreaterThan(0.04)
    // Zoomed in, 12 pixels are 2 cm: the stepped 0.25 was never within reach of it.
    expect(bendUnder(wall, doc, wallMidpoint({ ...wall, bulge: smooth }), 0.02, true)).toEqual({ bulge: smooth, smooth: true })
  })

  it('keeps the 25 cm steps with the pointer out of reach of the smooth bend, though its step is near it', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    // 0.18 m out: on the 0.25 step, which is within 5 cm of the smooth bend; the pointer is 11 cm from it.
    const at = wallMidpoint({ ...wall, bulge: 0.18 * Math.sign(smooth) })
    expect(bendUnder(wall, doc, at, 0.05, true)).toEqual({ bulge: 0.25 * Math.sign(smooth), smooth: false })
  })

  it('keeps the 25 cm steps with object snapping off', () => {
    const doc = corner()
    const wall = doc.walls.curve
    const [smooth] = wallSmoothBends(doc, wall)
    expect(bendUnder(wall, doc, wallMidpoint({ ...wall, bulge: smooth }), 0.02, false)).toEqual({ bulge: 0.25 * Math.sign(smooth), smooth: false })
  })
})
