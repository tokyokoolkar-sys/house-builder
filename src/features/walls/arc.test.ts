import { describe, expect, it } from 'vitest'
import type { Vec2, Wall } from '../../core/types'
import {
  arcLength,
  arcOf,
  tangentBulge,
  closestAlong,
  curveBounds,
  isCovered,
  leftNormalAt,
  liesAlong,
  mayMeet,
  meetingPoints,
  orderAlong,
  pointAt,
  polyline,
  subBulge,
  tangentAt,
  type Curve,
} from './arc'
import { at } from './testDocs'

const curve = (x1: number, z1: number, x2: number, z2: number, bulge = 0): Curve => ({
  a: at(x1, z1),
  b: at(x2, z2),
  bulge,
})

const close = (actual: Vec2, x: number, z: number, digits = 9) => {
  expect(actual.x).toBeCloseTo(x, digits)
  expect(actual.z).toBeCloseTo(z, digits)
}

/** Points as sorted "x,z" strings, rounded, each once. */
const spots = (points: Vec2[]) =>
  [...new Set(points.map((p) => `${Math.round(p.x * 1e5) / 1e5 + 0},${Math.round(p.z * 1e5) / 1e5 + 0}`))].sort()

// Eastward, bowing 1 m to the left (-z): radius 2.5 around (2, 1.5).
const east = curve(0, 0, 4, 0, 1)
// A half circle of radius 1 around (1, 0), bowing to -z.
const half = curve(0, 0, 2, 0, 1)
const HALF_SWEEP = 4 * Math.atan(0.5)

describe('arcOf', () => {
  it('has no circle for a straight curve, however long', () => {
    expect(arcOf(curve(0, 0, 4, 0))).toBeNull()
    expect(arcOf(curve(0, 0, 4, 0, 1e-9))).toBeNull()
    expect(arcOf(curve(1, 1, 1, 1, 1))).toBeNull()
  })

  it('finds the circle through the ends and the bowed midpoint', () => {
    const arc = arcOf(east)!
    close(arc.center, 2, 1.5)
    expect(arc.radius).toBeCloseTo(2.5)
    expect(arc.sweep).toBeCloseTo(HALF_SWEEP)
    expect(arc.length).toBeCloseTo(2.5 * HALF_SWEEP)
    expect(arc.startAngle).toBeCloseTo(Math.atan2(-1.5, -2))
    expect(arc.endAngle).toBeCloseTo(Math.atan2(-1.5, 2))
  })

  it('sweeps the other way around the mirrored centre for a negative bulge', () => {
    const arc = arcOf({ ...east, bulge: -1 })!
    close(arc.center, 2, -1.5)
    expect(arc.sweep).toBeCloseTo(-HALF_SWEEP)
  })

  it('centres a half circle on the chord', () => {
    const arc = arcOf(half)!
    close(arc.center, 1, 0)
    expect(arc.radius).toBeCloseTo(1)
    expect(arc.length).toBeCloseTo(Math.PI)
  })
})

describe('points along', () => {
  it('measures a straight curve by its chord', () => {
    expect(arcLength(curve(0, 0, 3, 4))).toBe(5)
    expect(pointAt(curve(0, 0, 3, 4), 2.5)).toEqual({ x: 1.5, z: 2 })
  })

  it('runs a → midpoint → b along the arc', () => {
    close(pointAt(east, 0), 0, 0)
    close(pointAt(east, arcLength(east) / 2), 2, -1)
    close(pointAt(east, arcLength(east)), 4, 0)
    close(pointAt(half, Math.PI / 2), 1, -1)
  })

  it('gives the unit tangent in the a→b sense', () => {
    close(tangentAt(east, 0), 0.6, -0.8)
    close(tangentAt(east, arcLength(east) / 2), 1, 0)
    close(tangentAt(east, arcLength(east)), 0.6, 0.8)
    close(tangentAt({ ...east, bulge: -1 }, 0), 0.6, 0.8)
    close(tangentAt(curve(0, 0, 0, 3), 1), 0, 1)
  })

  it('puts the left normal on the same side as the chord left normal', () => {
    // Left of an eastward wall is -z.
    close(leftNormalAt(east, arcLength(east) / 2), 0, -1)
    close(leftNormalAt({ ...east, bulge: -1 }, arcLength(east) / 2), 0, -1)
    close(leftNormalAt(curve(0, 0, 4, 0), 1), 0, -1)
  })

  it('is the same arc walked backwards with the bulge negated', () => {
    const back = curve(4, 0, 0, 0, -1)
    expect(arcLength(back)).toBeCloseTo(arcLength(east))
    const p = pointAt(east, 1)
    close(pointAt(back, arcLength(east) - 1), p.x, p.z)
  })
})

describe('closestAlong', () => {
  it('projects onto a straight curve and clamps', () => {
    const line = curve(1, 1, 5, 1)
    expect(closestAlong(line, at(2.5, 3))).toBe(1.5)
    expect(closestAlong(line, at(0, 1))).toBe(0)
    expect(closestAlong(line, at(9, 1))).toBe(4)
  })

  it('finds the arc length to the nearest point of the arc', () => {
    expect(closestAlong(east, at(2, -3))).toBeCloseTo(arcLength(east) / 2)
    expect(closestAlong(east, pointAt(east, 1.2))).toBeCloseTo(1.2)
  })

  it('picks the nearer end for a point outside the sweep', () => {
    expect(closestAlong(east, at(-1, 0.5))).toBe(0)
    expect(closestAlong(east, at(5, 0.5))).toBeCloseTo(arcLength(east))
    // Below the chord of a half circle: still nearer one end.
    expect(closestAlong(half, at(0.2, 0.9))).toBe(0)
    expect(closestAlong(half, at(1.8, 0.9))).toBeCloseTo(Math.PI)
  })

  it('answers something on the arc for its very centre', () => {
    expect(closestAlong(half, at(1, 0))).toBeCloseTo(Math.PI / 2)
  })
})

describe('polyline', () => {
  it('is just the two ends for a straight curve', () => {
    expect(polyline(curve(0, 0, 9, 0))).toEqual([at(0, 0), at(9, 0)])
  })

  it('uses 3 degree steps when the arc is short and sharp', () => {
    const points = polyline(half)
    // 180 / 3 = 60 segments (π m / 0.1 m would only ask for 32).
    expect(points).toHaveLength(61)
    expect(points[0]).toEqual(at(0, 0))
    expect(points.at(-1)).toEqual(at(2, 0))
    close(points[30], 1, -1)
  })

  it('uses 0.1 m steps when the arc is long', () => {
    // Radius 5, length 5π = 15.708 → 158 segments (180 / 3 would only ask for 60).
    expect(polyline(curve(0, 0, 10, 0, 5))).toHaveLength(159)
  })
})

describe('subBulge', () => {
  it('is zero on a straight curve', () => {
    expect(subBulge(curve(0, 0, 4, 0), 1, 3)).toBe(0)
  })

  it('keeps a piece on the same circle', () => {
    const bulge = subBulge(half, 0, Math.PI / 2)
    expect(bulge).toBeCloseTo(1 - Math.cos(Math.PI / 4))
    const piece = { a: pointAt(half, 0), b: pointAt(half, Math.PI / 2), bulge }
    expect(arcOf(piece)!.radius).toBeCloseTo(1)
    close(arcOf(piece)!.center, 1, 0)
    expect(arcLength(piece)).toBeCloseTo(Math.PI / 2)
  })

  it('keeps the sign', () => {
    expect(subBulge({ ...half, bulge: -1 }, 1, 2)).toBeLessThan(0)
  })
})

describe('meetingPoints', () => {
  const meet = (p: Curve, q: Curve) => {
    const one = spots(meetingPoints(p, q))
    // Which curve is asked first never changes the answer.
    expect(spots(meetingPoints(q, p))).toEqual(one)
    return one
  }

  it('finds where a straight curve crosses an arc', () => {
    expect(meet(east, curve(2, -3, 2, 3))).toEqual(['2,-1'])
  })

  it('finds both crossings of a long line', () => {
    expect(meet(half, curve(-1, -0.6, 3, -0.6))).toEqual(['0.2,-0.6', '1.8,-0.6'])
  })

  it('finds a tangent touch once', () => {
    expect(meet(east, curve(0, -1, 4, -1))).toEqual(['2,-1'])
  })

  it('finds nothing where they pass each other', () => {
    expect(meet(east, curve(0, -1.5, 4, -1.5))).toEqual([])
    // The line would cross the circle, but outside the arc's sweep.
    expect(meet(east, curve(2, 1, 2, 5))).toEqual([])
  })

  it('finds an end that rests on the other curve', () => {
    expect(meet(east, curve(2, -3, 2, -1))).toEqual(['2,-1'])
    expect(meet(east, curve(2, -3, 2, -1.2))).toEqual([])
  })

  it('finds the shared ends of an arc and its chord', () => {
    expect(meet(east, curve(0, 0, 4, 0))).toEqual(['0,0', '4,0'])
  })

  // Radius 5 around (0, 0) bowing east, and around (8, 0) bowing west.
  const left = curve(0, -5, 0, 5, 5)
  const right = curve(8, -5, 8, 5, -5)

  it('finds where two arcs cross', () => {
    expect(meet(left, right)).toEqual(['4,-3', '4,3'])
  })

  it('finds two arcs that touch from outside, once', () => {
    expect(meet(curve(0, -1, 0, 1, 1), curve(2, -1, 2, 1, -1))).toEqual(['1,0'])
  })

  it('finds two arcs that touch from inside, once', () => {
    // Radius 2 around (0, 0) and radius 1 around (1, 0) meet at (2, 0).
    expect(meet(curve(0, -2, 0, 2, 2), curve(1, -1, 1, 1, 1))).toEqual(['2,0'])
  })

  it('finds only the shared ends of the two halves of a circle', () => {
    expect(meet(half, { ...half, bulge: -1 })).toEqual(['0,0', '2,0'])
  })

  it('finds only the ends that overlap, on the same circle', () => {
    const quarter = subBulge(curve(-5, 0, 5, 0, 5), 0, (5 * Math.PI) / 2)
    const first = { a: at(-5, 0), b: at(0, -5), bulge: quarter }
    const second = { a: at(-3, -4), b: at(3, -4), bulge: 1 }
    expect(meet(first, second)).toEqual(['-3,-4', '0,-5'])
  })

  it('keeps straight curves on the v1 rules', () => {
    expect(meet(curve(0, 0, 4, 0), curve(2, -2, 2, 2))).toEqual(['2,0'])
  })
})

describe('orderAlong', () => {
  it('sorts by arc length and drops repeats', () => {
    const middle = pointAt(half, Math.PI / 2)
    expect(spots(orderAlong(half, [half.b, middle, half.a, middle]))).toEqual(['0,0', '1,-1', '2,0'])
    expect(orderAlong(half, [half.b, middle, half.a, middle])).toEqual([half.a, middle, half.b])
  })
})

describe('isCovered', () => {
  const quarter = 1 - Math.cos(Math.PI / 4)
  const first = curve(0, 0, 1, -1, quarter)
  const second = curve(1, -1, 2, 0, quarter)

  it('is covered by pieces of its own circle, in either direction', () => {
    expect(isCovered(half, [first, second])).toBe(true)
    expect(isCovered(half, [curve(2, 0, 0, 0, -1)])).toBe(true)
    expect(isCovered(first, [half])).toBe(true)
    expect(isCovered(second, [curve(2, 0, 0, 0, -1)])).toBe(true)
  })

  it('is not covered by part of itself', () => {
    expect(isCovered(half, [first])).toBe(false)
    expect(isCovered(half, [second])).toBe(false)
  })

  it('is not covered by the rest of the circle', () => {
    expect(isCovered(half, [{ ...half, bulge: -1 }])).toBe(false)
  })

  it('does not let straight and curved cover each other', () => {
    const chord = curve(0, 0, 2, 0)
    expect(isCovered(half, [chord])).toBe(false)
    expect(isCovered(chord, [half])).toBe(false)
  })

  it('is not covered by an arc of another circle between the same ends', () => {
    expect(isCovered(half, [{ ...half, bulge: 0.5 }])).toBe(false)
  })
})

describe('curveBounds', () => {
  it('includes the bow of an arc', () => {
    const bounds = curveBounds(half)
    expect(bounds.minX).toBeCloseTo(0)
    expect(bounds.maxX).toBeCloseTo(2)
    expect(bounds.minZ).toBeCloseTo(-1)
    expect(bounds.maxZ).toBeCloseTo(0)
  })

  it('is the ends of a straight curve', () => {
    expect(curveBounds(curve(3, 4, -1, 2))).toEqual({ minX: -1, maxX: 3, minZ: 2, maxZ: 4 })
  })
})

describe('mayMeet', () => {
  it('is false only of curves that neither meet nor run along each other, bent, slanted, touching or in line', () => {
    let seed = 7
    const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const some = (grid: number): Curve => {
      const spot = () => at(Math.round((next() * 8) / grid) * grid, Math.round((next() * 8) / grid) * grid)
      const [a, b] = [spot(), spot()]
      if (next() < 0.5) b.x = a.x
      const half = Math.hypot(b.x - a.x, b.z - a.z) / 2
      const kind = next()
      return { a, b, bulge: kind < 0.5 ? 0 : kind < 0.6 ? half : (next() * 2 - 1) * half }
    }
    let [apart, together] = [0, 0]
    for (let i = 0; i < 20_000; i++) {
      const [p, q] = [some([1, 0.5, 0.05][i % 3]), some([1, 0.5, 0.05][i % 3])]
      if (Math.hypot(p.a.x - p.b.x, p.a.z - p.b.z) < 0.01 || Math.hypot(q.a.x - q.b.x, q.a.z - q.b.z) < 0.01) continue
      const meets = meetingPoints(p, q).length > 0 || liesAlong(p, [q as Wall])
      if (mayMeet(p, q)) together++
      else apart++
      if (meets) expect(mayMeet(p, q), JSON.stringify([p, q])).toBe(true)
      expect(mayMeet(q, p)).toBe(mayMeet(p, q))
    }
    // It has something to say of many of them.
    expect(apart).toBeGreaterThan(3_000)
    expect(together).toBeGreaterThan(3_000)
  })

  it('counts the bow, and an end that only touches', () => {
    expect(mayMeet(half, curve(0, -1, 2, -1))).toBe(true)
    expect(mayMeet(curve(0, 0, 2, 0), curve(2, 0, 2, 3))).toBe(true)
    expect(mayMeet(curve(0, 0, 2, 0), curve(2.02, 0, 4, 0))).toBe(false)
  })
})

describe('tangentBulge (SPEC v19 rule 2)', () => {
  it('bends a quarter circle that leaves along the tangent and ends at the far point', () => {
    const bulge = tangentBulge(at(0, 0), at(1, 0), at(1, 1))
    expect(bulge).toBeCloseTo(Math.SQRT1_2 * Math.tan(Math.PI / 8), 9)
    // The arc it names is radius 1 and really leaves a along the tangent.
    const arc = curve(0, 0, 1, 1, bulge!)
    expect(arcOf(arc)!.radius).toBeCloseTo(1, 9)
    close(tangentAt(arc, 0), 1, 0)
    close(pointAt(arc, arcLength(arc)), 1, 1)
  })

  it('is 0 for a straight run on along the tangent', () => {
    expect(tangentBulge(at(0, 0), at(1, 0), at(3, 0))).toBe(0)
  })

  it('turns the other way when the end is on the other side', () => {
    const bulge = tangentBulge(at(0, 0), at(1, 0), at(1, -1))!
    expect(bulge).toBeCloseTo(-Math.SQRT1_2 * Math.tan(Math.PI / 8), 9)
    close(tangentAt(curve(0, 0, 1, -1, bulge), 0), 1, 0)
  })

  it('follows any tangent, not only the axes', () => {
    const bulge = tangentBulge(at(0, 0), at(0, 1), at(-1, 1))!
    expect(bulge).toBeCloseTo(Math.SQRT1_2 * Math.tan(Math.PI / 8), 9)
    close(tangentAt(curve(0, 0, -1, 1, bulge), 0), 0, 1)
  })

  it('lays a semicircle when the end is square to the tangent', () => {
    expect(tangentBulge(at(0, 0), at(1, 0), at(0, 2))).toBeCloseTo(1, 9)
  })

  it('gives null when the arc would turn more than 180°: the end lies behind the tangent', () => {
    expect(tangentBulge(at(0, 0), at(1, 0), at(-1, 0.5))).toBeNull()
    expect(tangentBulge(at(0, 0), at(1, 0), at(-2, 0))).toBeNull()
  })
})
