// v46 (SPEC v46 rules 4-6): curves through Smooth points.
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { arcLength, arcOf, tangentAt } from '../walls/arc'
import { biarcJoint, bulgeArriving, bulgeLeaving, hasSmooth, heading, resolveSmooth, spreadPerEdge, spreadPerPoint } from './smoothPoints'

const P = (x: number, z: number): Vec2 => ({ x, z })
const dir = (deg: number): Vec2 => ({ x: Math.cos((deg * Math.PI) / 180), z: Math.sin((deg * Math.PI) / 180) })
const near = (p: Vec2, q: Vec2, eps = 1e-9) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(eps)

/** The heading at the start and the end of drawn edge k of a resolved outline. */
function ends(nodes: Vec2[], bulges: number[], k: number): { start: Vec2; end: Vec2 } {
  const curve = { a: nodes[k], b: nodes[(k + 1) % nodes.length], bulge: bulges[k] }
  return { start: tangentAt(curve, 0), end: tangentAt(curve, arcLength(curve)) }
}

describe('arcs from a heading', () => {
  it('leaves a in the heading asked for, up to a half circle either way', () => {
    for (const deg of [-89, -60, -30, -5, 0, 5, 30, 60, 89]) {
      const t = dir(deg)
      const curve = { a: P(0, 0), b: P(4, 0), bulge: bulgeLeaving(P(0, 0), P(4, 0), t) }
      near(tangentAt(curve, 0), t, 1e-9)
    }
  })

  it('arrives at b in the heading asked for', () => {
    for (const deg of [-80, -45, -10, 0, 10, 45, 80]) {
      const a = P(1, 2)
      const b = P(4, -1)
      // b − a heads at −45°: the heading is turned by that.
      const turned = dir(deg - 45)
      const bent = { a, b, bulge: bulgeArriving(a, b, turned) }
      near(tangentAt(bent, arcLength(bent)), turned, 1e-9)
    }
  })

  it('holds a heading past square to the chord to a half circle', () => {
    const bulge = bulgeLeaving(P(0, 0), P(4, 0), dir(150))
    expect(Math.abs(bulge)).toBeCloseTo(2, 9)
    // Positive bows to the chord's left: (0, -1) side for a chord along +x (Wall.bulge's sign).
    expect(Math.sign(bulgeLeaving(P(0, 0), P(4, 0), dir(-30)))).toBe(1)
  })
})

describe('the biarc', () => {
  it('meets each end in its heading, and its two arcs share a heading at the joint', () => {
    const cases: [Vec2, Vec2, Vec2, Vec2][] = [
      [P(0, 0), dir(30), P(5, 1), dir(-20)],
      [P(0, 0), dir(-40), P(3, 3), dir(80)],
      [P(2, 1), dir(10), P(6, 1), dir(10)],
      [P(0, 0), dir(60), P(4, 0), dir(60)],
    ]
    for (const [a, ta, b, tb] of cases) {
      const j = biarcJoint(a, ta, b, tb)!
      expect(j).not.toBeNull()
      const first = { a, b: j, bulge: bulgeLeaving(a, j, ta) }
      const second = { a: j, b, bulge: bulgeArriving(j, b, tb) }
      near(tangentAt(first, 0), ta)
      near(tangentAt(second, arcLength(second)), tb)
      near(tangentAt(first, arcLength(first)), tangentAt(second, 0), 1e-9)
    }
  })

  it('is one circle, jointed at its middle, where one arc already has both headings', () => {
    const a = P(0, 0)
    const b = P(4, 0)
    const j = biarcJoint(a, dir(-40), b, dir(40))!
    const one = arcOf({ a, b: j, bulge: bulgeLeaving(a, j, dir(-40)) })!
    const two = arcOf({ a: j, b, bulge: bulgeArriving(j, b, dir(40)) })!
    near(one.center, two.center, 1e-9)
    expect(one.radius).toBeCloseTo(two.radius, 9)
    expect(j.x).toBeCloseTo(2, 9)
  })

  it('is an S through the middle when both ends head the same way and b is not ahead of a', () => {
    // Heading +x at (0, 0) and at (0, 1): no two tangents meet, yet two half circles do it.
    const [a, b] = [P(0, 0), P(0, 1)]
    const j = biarcJoint(a, dir(0), b, dir(0))!
    near(j, P(0, 0.5))
    const first = { a, b: j, bulge: bulgeLeaving(a, j, dir(0)) }
    const second = { a: j, b, bulge: bulgeArriving(j, b, dir(0)) }
    near(tangentAt(first, 0), dir(0))
    near(tangentAt(second, arcLength(second)), dir(0))
    near(tangentAt(first, arcLength(first)), tangentAt(second, 0), 1e-9)
  })

  it('shares one heading at its joint, close to its two points, for headings all round (unless an arc is held to a half circle)', () => {
    let checked = 0
    for (let ia = -170; ia <= 180; ia += 25) {
      for (let ib = -170; ib <= 180; ib += 25) {
        const [a, b] = [P(1, 2), P(4, 3)]
        const [ta, tb] = [dir(ia), dir(ib)]
        const j = biarcJoint(a, ta, b, tb)!
        // Never farther from the chord's middle than half the chord: the joint circle's arc is at most a half circle.
        expect(Math.hypot(j.x - 2.5, j.z - 2.5)).toBeLessThanOrEqual(Math.hypot(3, 1) / 2 + 1e-9)
        const first = { a, b: j, bulge: bulgeLeaving(a, j, ta) }
        const second = { a: j, b, bulge: bulgeArriving(j, b, tb) }
        const held = [first, second].some((arc) => Math.abs(Math.abs(arc.bulge) - Math.hypot(arc.b.x - arc.a.x, arc.b.z - arc.a.z) / 2) < 1e-9)
        // Headings within 60° of the chord (18.4°) never need more than a half circle.
        const turn = (deg: number) => Math.abs(((deg - 18.43 + 540) % 360) - 180)
        if (turn(ia) <= 60 && turn(ib) <= 60) expect(held).toBe(false)
        if (held) continue
        near(tangentAt(first, 0), ta)
        near(tangentAt(second, arcLength(second)), tb)
        near(tangentAt(first, arcLength(first)), tangentAt(second, 0), 1e-7)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(60)
  })
})

describe('resolveSmooth', () => {
  const square = [P(0, 0), P(4, 0), P(4, 4), P(0, 4)]
  const flat = [0, 0, 0, 0]

  it('gives back the same arrays when no point is Smooth', () => {
    for (const smooth of [undefined, [false, false, false, false]]) {
      const r = resolveSmooth(square, flat, smooth)
      expect(r.nodes).toBe(square)
      expect(r.bulges).toBe(flat)
      expect(r.edge).toEqual([0, 1, 2, 3])
      expect(r.point).toEqual([0, 1, 2, 3])
    }
    expect(hasSmooth(undefined)).toBe(false)
    expect(hasSmooth([false, true])).toBe(true)
  })

  it('bends only the two edges at one Smooth point, through it in its heading; the others keep their bulges', () => {
    const r = resolveSmooth(square, [0, 0, 0.5, 0], [false, true, false, false])
    expect(r.nodes).toEqual(square)
    expect(r.edge).toEqual([0, 1, 2, 3])
    expect(r.bulges[2]).toBe(0.5)
    expect(r.bulges[3]).toBe(0)
    const t = heading(square, 1)!
    near(t, dir(45))
    near(ends(r.nodes, r.bulges, 0).end, t)
    near(ends(r.nodes, r.bulges, 1).start, t)
  })

  it('flows all the way round when every point is Smooth: two arcs an edge, one heading at every point and joint', () => {
    const r = resolveSmooth(square, flat, [true, true, true, true])
    expect(r.nodes).toHaveLength(8)
    expect(r.edge).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
    expect(r.point).toEqual([0, -1, 1, -1, 2, -1, 3, -1])
    for (let k = 0; k < 8; k++) near(ends(r.nodes, r.bulges, k).end, ends(r.nodes, r.bulges, (k + 1) % 8).start, 1e-9)
  })

  it('draws a Smooth point with no heading (its neighbours on one spot) as a Sharp one', () => {
    const round = [P(0, 0), P(4, 0)]
    const r = resolveSmooth(round, [2, 2], [true, true])
    expect(r.nodes).toEqual(round)
    expect(r.bulges).toEqual([2, 2])
  })

  it('spreads values kept per stored edge and per stored point over the drawn ones', () => {
    const r = resolveSmooth(square, flat, [true, true, false, false])
    expect(r.edge).toEqual([0, 0, 1, 2, 3])
    expect(spreadPerEdge([0.3, 0, 0.5, 0.1], r)).toEqual([0.3, 0.3, 0, 0.5, 0.1])
    expect(spreadPerPoint(['a', 'b', 'c', 'd'], r, null)).toEqual(['a', null, 'b', 'c', 'd'])
  })
})
