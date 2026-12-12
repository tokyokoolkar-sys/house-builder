import { describe, expect, it } from 'vitest'
import { MIN_EDGE, OFF_LOT, outwardNormal, PULL_STOPPED, pullEdge, pullOutline } from './pullEdge'
import { onLot } from './lot'
import type { Vec2 } from './types'
import { LOT_DEFAULT } from './constants'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const at = (x: number, z: number): Vec2 => ({ x, z })
const zeros = (nodes: readonly Vec2[]) => nodes.map(() => 0)

/** 4 × 3, edges: 0 along the top (z = 0, out is -z), 1 right (out +x), 2 bottom (out +z), 3 left (out -x). */
const RECT = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
/** The same rectangle the other way round. */
const RECT_REVERSED = [at(0, 0), at(0, 3), at(4, 3), at(4, 0)]
/** An L: 4 × 2 along the bottom, 2 × 4 up the left; the notch is x > 2, z > 2. */
const L = [at(0, 0), at(4, 0), at(4, 2), at(2, 2), at(2, 4), at(0, 4)]
/** Right angle at the origin, legs 4 (x) and 3 (z), hypotenuse 5. */
const TRIANGLE = [at(0, 0), at(4, 0), at(0, 3)]
/** A U: two arms 2 wide, joined along the bottom, open at z = 4. */
const U = [at(0, 0), at(6, 0), at(6, 4), at(4, 4), at(4, 1), at(2, 1), at(2, 4), at(0, 4)]

const pulled = (nodes: Vec2[], index: number, distance: number, bulges = zeros(nodes)) => pullEdge(nodes, bulges, index, distance)

/** The points of an outline as a sorted list, to compare outlines whatever node they start from. */
const asSet = (nodes: readonly Vec2[]) => nodes.map(({ x, z }) => `${x},${z}`).sort()

describe('pullEdge on a rectangle', () => {
  it.each([
    [0, [at(0, -1), at(4, -1), at(4, 3), at(0, 3)]],
    [1, [at(0, 0), at(5, 0), at(5, 3), at(0, 3)]],
    [2, [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]],
    [3, [at(-1, 0), at(4, 0), at(4, 3), at(-1, 3)]],
  ])('grows by moving edge %i out', (index, expected) => {
    expect(pulled(RECT, index, 1)).toEqual({ nodes: expected, bulges: [0, 0, 0, 0] })
  })

  it.each([
    [0, [at(0, 1), at(4, 1), at(4, 3), at(0, 3)]],
    [1, [at(0, 0), at(3, 0), at(3, 3), at(0, 3)]],
    [2, [at(0, 0), at(4, 0), at(4, 2), at(0, 2)]],
    [3, [at(1, 0), at(4, 0), at(4, 3), at(1, 3)]],
  ])('shrinks by moving edge %i in', (index, expected) => {
    expect(pulled(RECT, index, -1)?.nodes).toEqual(expected)
  })

  it('stays a rectangle, so a gable pulled this way still is one', () => {
    const { nodes } = pulled(RECT, 0, 0.35)!
    const [a, b, c, d] = nodes
    expect(b.x - a.x).toBeCloseTo(c.x - d.x, 9)
    expect(c.z - b.z).toBeCloseTo(d.z - a.z, 9)
    expect(a.x).toBe(d.x)
  })

  it('gives clean numbers, not float dust', () => {
    expect(pulled(RECT, 0, 0.3)?.nodes[0]).toEqual(at(0, -0.3))
    expect(pulled(TRIANGLE, 1, 1)?.nodes[1].x).toBe(5.666666667)
  })

  it('leaves the outline it was given alone', () => {
    const nodes = RECT.map((p) => ({ ...p }))
    const bulges = [0.2, 0, 0, 0]
    pullEdge(nodes, bulges, 0, 1)
    expect(nodes).toEqual(RECT)
    expect(bulges).toEqual([0.2, 0, 0, 0])
  })
})

describe('pullEdge on other outlines', () => {
  it('moves an edge of an L shape out and in, its neighbours stretching or shrinking', () => {
    // The long outer edge.
    expect(pulled(L, 0, 1)?.nodes).toEqual([at(0, -1), at(4, -1), at(4, 2), at(2, 2), at(2, 4), at(0, 4)])
    // Out of the notch's floor (away from the inside, so into the notch): the arm grows.
    expect(pulled(L, 2, 1)?.nodes).toEqual([at(0, 0), at(4, 0), at(4, 3), at(2, 3), at(2, 4), at(0, 4)])
    // Into the body from the notch's wall: the arm gets thinner.
    expect(pulled(L, 3, -1)?.nodes).toEqual([at(0, 0), at(4, 0), at(4, 2), at(1, 2), at(1, 4), at(0, 4)])
  })

  it('refuses an L pulled until the arm has gone', () => {
    expect(pulled(L, 3, -2)).toBeNull()
    expect(pulled(L, 2, -2)).toBeNull()
  })

  it('moves a triangle side, and the other two sides meet it where their lines do', () => {
    const out = pulled(TRIANGLE, 1, 1)!.nodes
    // The hypotenuse 3x + 4z = 12 moves to 3x + 4z = 17.
    expect(out[0]).toEqual(at(0, 0))
    expect(out[1].x).toBeCloseTo(17 / 3, 8)
    expect(out[1].z).toBe(0)
    expect(out[2].x).toBe(0)
    expect(out[2].z).toBeCloseTo(17 / 4, 8)
    const inward = pulled(TRIANGLE, 1, -1)!.nodes
    expect(inward[1].x).toBeCloseTo(7 / 3, 8)
    expect(inward[2].z).toBeCloseTo(7 / 4, 8)
  })

  it('stops a triangle just short of the point where a side vanishes', () => {
    expect(pulled(TRIANGLE, 1, -2.3)).not.toBeNull()
    expect(pulled(TRIANGLE, 1, -2.35)).toBeNull()
    expect(pulled(TRIANGLE, 1, -2.4)).toBeNull()
  })

  it('moves the shared node straight out when a neighbour is parallel to the moved edge', () => {
    // (2, 0) sits on the top edge, so the edge after edge 0 runs the same way.
    const fused = [at(0, 0), at(2, 0), at(4, 0), at(4, 3), at(0, 3)]
    expect(pulled(fused, 0, 1)?.nodes).toEqual([at(0, -1), at(2, -1), at(4, 0), at(4, 3), at(0, 3)])
    expect(pulled(fused, 1, 1)?.nodes).toEqual([at(0, 0), at(2, -1), at(4, -1), at(4, 3), at(0, 3)])
    expect(pulled(fused, 0, -1)?.nodes).toEqual([at(0, 1), at(2, 1), at(4, 0), at(4, 3), at(0, 3)])
  })
})

describe('pullEdge and bulges', () => {
  it('lets the moved edge keep its bulge, and every edge it did not touch', () => {
    const bulges = [0.5, 0, -0.2, 0]
    expect(pullEdge(RECT, bulges, 0, 1)?.bulges).toEqual([0.5, 0, -0.2, 0])
  })

  it('keeps a curved edge\'s bulge when pulling it changes its chord', () => {
    // A trapezoid: its sides lean in, so pulling the short top edge out narrows it, from 2 m to 4/3.
    const trapezoid = [at(0, 0), at(4, 0), at(3, 3), at(1, 3)]
    const out = pullEdge(trapezoid, [0, 0, 0.4, 0], 2, 1)!
    expect(out.nodes[2].x - out.nodes[3].x).toBeCloseTo(4 / 3, 6)
    expect(out.bulges).toEqual([0, 0, 0.4, 0])
  })

  it('holds a curved neighbour\'s bulge to half its new chord, either way', () => {
    // Edge 3 runs (0, 3) to (0, 0); pulling edge 0 in by 1.5 leaves it 1.5 long.
    expect(pullEdge(RECT, [0, 0, 0, 1.4], 0, -1.5)?.bulges).toEqual([0, 0, 0, 0.75])
    expect(pullEdge(RECT, [0, 0, 0, -1.4], 0, -1.5)?.bulges).toEqual([0, 0, 0, -0.75])
    // Edge 1 is the neighbour at the other end of edge 0.
    expect(pullEdge(RECT, [0, 1.4, 0, 0], 0, -1.5)?.bulges).toEqual([0, 0.75, 0, 0])
  })

  it('leaves a bulge that still fits as it is', () => {
    expect(pullEdge(RECT, [0, 0, 0, 0.5], 0, -1.5)?.bulges).toEqual([0, 0, 0, 0.5])
  })

  it('refuses an outline whose moved edge would be bent past a half circle', () => {
    const trapezoid = [at(0, 0), at(4, 0), at(3, 3), at(1, 3)]
    // Edge 0 is 4 long and bent as far as it may be; pulling it in narrows it.
    expect(pullEdge(trapezoid, [1.9, 0, 0, 0], 0, 0)).not.toBeNull()
    expect(pullEdge(trapezoid, [1.9, 0, 0, 0], 0, -1)).toBeNull()
  })
})

describe('pullEdge refuses', () => {
  it('an edge that would become shorter than 0.1 m', () => {
    // Pulling the top in by 2.9 leaves the sides 0.1 long: allowed. A hair more is not.
    expect(MIN_EDGE).toBe(0.1)
    expect(pulled(RECT, 0, -2.9)).not.toBeNull()
    expect(pulled(RECT, 0, -2.95)).toBeNull()
    expect(pulled(RECT, 0, -3)).toBeNull()
  })

  it('a pull that jumps clean over the far side, leaving a flipped outline', () => {
    expect(pulled(RECT, 0, -3.5)).toBeNull()
    expect(pulled(RECT, 0, -10)).toBeNull()
  })

  it('an outline that would cross itself', () => {
    // The U's bottom pulled in until it cuts across the notch's walls (the notch floor is at z = 1).
    expect(pulled(U, 0, -0.5)).not.toBeNull()
    expect(pulled(U, 0, -1)).toBeNull()
    expect(pulled(U, 0, -1.5)).toBeNull()
  })

  it('an outline whose sides would touch', () => {
    // The right arm's inner wall pulled left until it is 0.1 m from the left arm: still apart. Any more and
    // the notch floor between them is gone, or turned round.
    expect(pulled(U, 3, 1.9)).not.toBeNull()
    expect(pulled(U, 3, 1.95)).toBeNull()
    expect(pulled(U, 3, 2.5)).toBeNull()
  })

  it('a distance that is not a number', () => {
    expect(pulled(RECT, 0, NaN)).toBeNull()
    expect(pulled(RECT, 0, Infinity)).toBeNull()
    expect(pulled(RECT, 0, -Infinity)).toBeNull()
  })

  it('an edge that is not there, and outlines too small to have neighbours', () => {
    expect(pulled(RECT, -1, 1)).toBeNull()
    expect(pulled(RECT, 4, 1)).toBeNull()
    expect(pulled(RECT, 0.5, 1)).toBeNull()
    expect(pullEdge([at(-2, 0), at(2, 0)], [2, 2], 0, 1)).toBeNull()
  })

  it('an edge of no length', () => {
    expect(pulled([at(0, 0), at(0, 0), at(4, 3)], 0, 1)).toBeNull()
  })
})

describe('pullEdge by 0', () => {
  it('gives an equal outline, and a new one', () => {
    const bulges = [0.2, 0, 0, -0.1]
    const same = pullEdge(RECT, bulges, 2, 0)!
    expect(same).toEqual({ nodes: RECT, bulges })
    expect(same.nodes).not.toBe(RECT)
    expect(same.bulges).not.toBe(bulges)
  })
})

describe('which side is out', () => {
  it.each([0, 1, 2, 3])('is the same pulling edge %i of a clockwise rectangle as an anticlockwise one', (edge) => {
    // The reversed outline runs the other way, so its edge for the same side has another number: side k of
    // RECT is edge (3 - k) of the reversed one.
    const reversedEdge = 3 - edge
    for (const distance of [1, -1, 0.35]) {
      const a = pulled(RECT, edge, distance)!
      const b = pulled(RECT_REVERSED, reversedEdge, distance)!
      expect(asSet(b.nodes)).toEqual(asSet(a.nodes))
    }
  })

  it('is the same for an L shape reversed', () => {
    const reversed = [...L].reverse()
    // L's edge 2 (4,2)→(2,2) is edge 2 of the reversed list too: [(0,4),(2,4),(2,2),(4,2),(4,0),(0,0)].
    const a = pulled(L, 2, 1)!
    const b = pulled(reversed, 2, 1)!
    expect(asSet(b.nodes)).toEqual(asSet(a.nodes))
  })

  it('points the normal away from the inside, whichever way the outline runs', () => {
    expect(outwardNormal(RECT, zeros(RECT), 0)).toEqual(at(0, -1))
    expect(outwardNormal(RECT, zeros(RECT), 1)).toEqual(at(1, 0))
    // Reversed: edge 3 is the top, from (4, 0) to (0, 0).
    expect(outwardNormal(RECT_REVERSED, zeros(RECT_REVERSED), 3)).toEqual(at(0, -1))
    expect(outwardNormal(L, zeros(L), 2)).toEqual(at(0, 1))
  })

  it('does not take a curve for the other way round', () => {
    // A half-circle bulge keeps the same side out.
    expect(outwardNormal(RECT, [3, 0, 0, 0], 2)).toEqual(at(0, 1))
  })
})

describe('pullOutline', () => {
  it('gives the outline when it can be pulled', () => {
    expect(pullOutline(RECT, zeros(RECT), 0, 1, LOT24)).toEqual({ nodes: [at(0, -1), at(4, -1), at(4, 3), at(0, 3)], bulges: [0, 0, 0, 0] })
  })

  it('says why not when it cannot', () => {
    expect(pullOutline(RECT, zeros(RECT), 0, -3, LOT24)).toBe(PULL_STOPPED)
  })

  it('stops a side at the edge of the lot, which is on it', () => {
    const edge = [at(8, 0), at(12, 0), at(12, 3), at(8, 3)]
    expect(pullOutline(edge, zeros(edge), 1, 0, LOT24)).not.toBe(OFF_LOT)
    expect(pullOutline(edge, zeros(edge), 1, 0.05, LOT24)).toBe(OFF_LOT)
    expect(pullOutline(edge, zeros(edge), 1, -1, LOT24)).toEqual({ nodes: [at(8, 0), at(11, 0), at(11, 3), at(8, 3)], bulges: [0, 0, 0, 0] })
  })

  it('does not mind a corner it does not move being off the lot', () => {
    const far = [at(8, 0), at(14, 0), at(14, 3), at(8, 3)]
    expect(pullOutline(far, zeros(far), 3, 1, LOT24)).toEqual({ nodes: [at(7, 0), at(14, 0), at(14, 3), at(7, 3)], bulges: [0, 0, 0, 0] })
  })
})

describe('onLot', () => {
  it('holds the lot, edges included', () => {
    expect(onLot(LOT24, at(12, -12))).toBe(true)
    expect(onLot(LOT24, at(0, 0))).toBe(true)
    expect(onLot(LOT24, at(12.01, 0))).toBe(false)
    expect(onLot(LOT24, at(0, -12.5))).toBe(false)
  })
})
