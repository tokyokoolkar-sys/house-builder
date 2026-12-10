// A dragged bend lands on the smooth bend in reach (SPEC v11 rule 7).
import { describe, expect, it } from 'vitest'
import { smoothCatch } from './drawing'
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
