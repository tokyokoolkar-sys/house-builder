import { describe, expect, it } from 'vitest'
import type { RoofShape, Vec2 } from '../../core/types'
import { arcLength, tangentAt } from './arc'
import { bendFromEnd, bendFromStart, roofEdgeSmoothBends, smoothBends, smoothestBend, smoothWall, snapBend, wallSmoothBends } from './smooth'
import { at, docWith } from './testDocs'

const close = (v: Vec2, w: Vec2) => {
  expect(v.x).toBeCloseTo(w.x, 6)
  expect(v.z).toBeCloseTo(w.z, 6)
}

describe('smooth bends (SPEC v11 Q15)', () => {
  it('a bend tangent at the start leaves a along the edge before it, checked against the arc maths', () => {
    for (const before of [at(0, 1), at(1, 0), at(-0.6, 0.8), at(0.28, -0.96)]) {
      const a = at(1, 2)
      const b = at(4, 3)
      const bulge = bendFromStart(a, b, before)!
      close(tangentAt({ a, b, bulge }, 0), before)
    }
  })

  it('a bend tangent at the end arrives at b along the edge after it', () => {
    for (const after of [at(0, 1), at(-1, 0), at(0.6, 0.8)]) {
      const a = at(-2, 0)
      const b = at(1, -1)
      const curve = { a, b, bulge: bendFromEnd(a, b, after)! }
      close(tangentAt(curve, arcLength(curve)), after)
    }
  })

  it("the user's corner: a 90° turn over a √2 chord is smooth at 0.293 m, not the 0.25 drawn", () => {
    // The upper-level wall (-3,5) → (-2,6) between a wall running +z into it and one running +x out of it.
    const bends = smoothBends(at(-3, 5), at(-2, 6), at(0, 1), at(1, 0))
    expect(bends).toHaveLength(1)
    expect(Math.abs(bends[0])).toBeCloseTo((Math.SQRT2 / 2) * Math.tan(Math.PI / 8), 6)
    expect(Math.abs(bends[0])).toBeCloseTo(0.2929, 4)
  })

  it('a straight edge in line with both neighbours is smooth at 0', () => {
    expect(smoothBends(at(0, 0), at(2, 0), at(1, 0), at(1, 0))).toEqual([0])
  })

  it('a turn the arc cannot follow gives no bend', () => {
    expect(bendFromStart(at(0, 0), at(1, 0), at(-1, 0.001))).toBeNull()
  })

  it('snaps a dragged bend only within the tolerance, to the nearest smooth bend', () => {
    expect(snapBend(0.27, [0.293, 0.1], 0.03)).toBe(0.293)
    expect(snapBend(0.2, [0.293], 0.03)).toBeNull()
    expect(smoothestBend(0.25, [0.293, -0.5])).toBe(0.293)
    expect(smoothestBend(0.25, [])).toBeNull()
  })
})

describe('Make smooth on a wall', () => {
  // A wall running up x = -3, the curved corner, a wall running along z = 6.
  const corner = () => {
    const doc = docWith({ up: [-3, 3, -3, 5], top: [-2, 6, 2, 6] })
    doc.walls.curve = { ...docWith({ curve: [-3, 5, -2, 6] }).walls.curve, bulge: -0.25 }
    return doc
  }

  it('finds the one smooth bend for the corner wall', () => {
    const doc = corner()
    const bends = wallSmoothBends(doc, doc.walls.curve)
    expect(bends).toHaveLength(1)
    expect(Math.abs(bends[0])).toBeCloseTo(0.2929, 4)
    // Same sign as the user's drawn bow.
    expect(Math.sign(bends[0])).toBe(-1)
  })

  it('bends the wall and the roof edge sitting on it, drawn either way round', () => {
    const doc = corner()
    const roof = (bulges: number[], nodes: Vec2[]): RoofShape => ({
      id: 'r',
      levelId: 'ground',
      nodes,
      bulges,
      style: 'flat',
      pitchDeg: 35,
      pitchDegB: 35,
      ridgeAlongFirstEdge: true,
      overhangs: nodes.map(() => 0),
      baseOffset: 0,
      slabThickness: 0.2,
      slopes: { kind: 'membrane', color: 'chalk' },
      ends: { kind: 'plaster', color: 'chalk' },
    })
    // The roof runs the other way round the corner: (-2,6) → (-3,5), so its bulge has the other sign.
    doc.roofs.r = roof([0, 0.25, 0, 0], [at(2, 6), at(-2, 6), at(-3, 5), at(-3, -2)])
    const result = smoothWall(doc, 'curve')
    if (!('doc' in result)) throw new Error(JSON.stringify(result))
    const bend = result.doc.walls.curve.bulge
    expect(bend).toBeCloseTo(-0.2929, 4)
    expect(result.doc.roofs.r.bulges).toEqual([0, -bend, 0, 0])
    expect(doc.walls.curve.bulge).toBe(-0.25)
  })

  it('is unchanged for a free-standing wall and for one already smooth', () => {
    const lone = docWith({ w: [0, 0, 3, 0] })
    expect(smoothWall(lone, 'w')).toEqual({ unchanged: true })
    const doc = corner()
    const once = smoothWall(doc, 'curve')
    if (!('doc' in once)) throw new Error('not bent')
    expect(smoothWall(once.doc, 'curve')).toEqual({ unchanged: true })
  })

  it('a roof edge between two straight edges at right angles finds the same bend', () => {
    const nodes = [at(2, 6), at(-2, 6), at(-3, 5), at(-3, -2)]
    const bends = roofEdgeSmoothBends({ nodes, bulges: [0, 0.25, 0, 0] }, 1)
    expect(bends).toHaveLength(1)
    expect(bends[0]).toBeCloseTo(0.2929, 4)
  })
})
