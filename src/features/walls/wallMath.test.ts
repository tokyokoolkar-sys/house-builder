import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import {
  flatOpeningFits,
  openingPlacement,
  wallClosestAlong,
  wallDirection,
  wallHit,
  wallLeftNormal,
  wallLeftNormalAt,
  wallLength,
  wallMidpoint,
  wallPointAt,
  wallPolyline,
  wallRotationY,
  wallTangentAt,
} from './wallMath'
import { wall } from './testDocs'

const east = wall('e', [1, 1, 5, 1])
const south = wall('s', [0, 0, 0, 3])

describe('wall maths', () => {
  it('measures a wall', () => {
    expect(wallLength(east)).toBe(4)
  })

  it('points from a to b', () => {
    expect(wallDirection(east)).toEqual({ x: 1, z: 0 })
    expect(wallDirection(south)).toEqual({ x: 0, z: 1 })
  })

  it('puts left of an eastward wall towards -z, as seen from above', () => {
    expect(wallLeftNormal(east)).toEqual({ x: 0, z: -1 })
    expect(wallLeftNormal(south)).toEqual({ x: 1, z: 0 })
  })

  it('gives a zero-length wall no direction rather than NaN', () => {
    expect(wallDirection(wall('z', [2, 2, 2, 2]))).toEqual({ x: 0, z: 0 })
  })

  it.each([east, south, wall('w', [5, 1, 1, 1]), wall('n', [0, 3, 0, 0])])(
    'turns local +x along the wall and local -z to its left ($id)',
    (w) => {
      const turned = (v: Vector3) => v.applyAxisAngle(new Vector3(0, 1, 0), wallRotationY(w))
      const along = turned(new Vector3(1, 0, 0))
      const left = turned(new Vector3(0, 0, -1))
      expect(along.x).toBeCloseTo(wallDirection(w).x)
      expect(along.z).toBeCloseTo(wallDirection(w).z)
      expect(left.x).toBeCloseTo(wallLeftNormal(w).x)
      expect(left.z).toBeCloseTo(wallLeftNormal(w).z)
    },
  )
})

describe('wallHit', () => {
  it('reports how far along, how high and on which side', () => {
    expect(wallHit(east, { x: 2.5, y: 1.2, z: 0.925 })).toEqual({
      wallId: 'e',
      along: 1.5,
      y: 1.2,
      side: 'left',
      point: { x: 2.5, z: 0.925 },
    })
    expect(wallHit(east, { x: 2.5, y: 1.2, z: 1.075 }).side).toBe('right')
  })

  it('clamps along to the wall', () => {
    expect(wallHit(east, { x: 0.9, y: 1, z: 1 }).along).toBe(0)
    expect(wallHit(east, { x: 5.07, y: 1, z: 1 }).along).toBe(4)
  })
})

// (0,0)→(4,0) bowing 1 m towards -z: radius 2.5 around (2, 1.5).
const bowed = { ...wall('c', [0, 0, 4, 0]), bulge: 1 }
// A half circle of radius 2 around (2, 0).
const tight = { ...wall('t', [0, 0, 4, 0]), bulge: 2 }

describe('curved walls', () => {
  it('measures along the arc', () => {
    expect(wallLength(bowed)).toBeCloseTo(5 * Math.atan(0.5) * 2)
    expect(wallLength(tight)).toBeCloseTo(2 * Math.PI)
  })

  it('keeps direction and left normal on the chord', () => {
    expect(wallDirection(bowed)).toEqual({ x: 1, z: 0 })
    expect(wallLeftNormal(bowed)).toEqual({ x: 0, z: -1 })
  })

  it('has its midpoint on the arc', () => {
    expect(wallMidpoint(bowed).x).toBeCloseTo(2)
    expect(wallMidpoint(bowed).z).toBeCloseTo(-1)
    expect(wallMidpoint(east)).toEqual({ x: 3, z: 1 })
  })

  it('gives point, tangent, normal and polyline along the arc', () => {
    expect(wallPointAt(tight, Math.PI).z).toBeCloseTo(-2)
    expect(wallTangentAt(tight, 0).z).toBeCloseTo(-1)
    // Heading north at a, so left is west: out of the bow.
    expect(wallLeftNormalAt(tight, 0).x).toBeCloseTo(-1)
    expect(wallPolyline(east)).toEqual([east.a, east.b])
    expect(wallPolyline(tight)).toHaveLength(64)
  })

  it('finds how far along a straight wall is closest to a point, held within its ends', () => {
    // From (1,1) east to (5,1).
    expect(wallClosestAlong(east, { x: 3.5, z: 4 })).toBeCloseTo(2.5)
    expect(wallClosestAlong(east, { x: -2, z: 1 })).toBe(0)
    expect(wallClosestAlong(east, { x: 9, z: 0 })).toBe(4)
  })

  it('finds it by arc length on a curved wall', () => {
    // A half circle of radius 2 around (2, 0), from (0,0) over (2,-2) to (4,0).
    expect(wallClosestAlong(tight, { x: 2, z: -5 })).toBeCloseTo(Math.PI)
    expect(wallClosestAlong(tight, { x: 2 - 3, z: -3 })).toBeCloseTo(Math.PI / 2)
    expect(wallClosestAlong(tight, { x: 0, z: 1 })).toBe(0)
    expect(wallClosestAlong(tight, { x: 4, z: 1 })).toBeCloseTo(2 * Math.PI)
  })

  it('reports a hit by arc length and by the side of the arc it is on', () => {
    // Outside the bow at the top of the circle, 7.5 cm out.
    const outer = wallHit(tight, { x: 2, y: 1, z: -2.075 })
    expect(outer.along).toBeCloseTo(Math.PI)
    expect(outer.side).toBe('left')
    expect(wallHit(tight, { x: 2, y: 1, z: -1.925 }).side).toBe('right')
    // Near a, between the chord and the arc: still inside the circle.
    expect(wallHit(tight, { x: 0.5, y: 1, z: -0.5 }).side).toBe('right')
  })
})

describe('flatOpeningFits', () => {
  it('always fits a straight wall', () => {
    expect(flatOpeningFits(east, 2, 3.9)).toBe(true)
  })

  it('refuses an opening whose chord the arc bows more than 5 cm from', () => {
    // On radius 2: a 0.8 m window bows 4.0 cm, a 0.9 m door 5.04 cm.
    expect(flatOpeningFits(tight, 3, 0.8)).toBe(true)
    expect(flatOpeningFits(tight, 3, 0.9)).toBe(false)
  })
})

describe('openingPlacement', () => {
  it('is the point at the offset on a straight wall', () => {
    expect(openingPlacement(south, 1, 0.9)).toEqual({ center: { x: 0, z: 1 }, rotationY: wallRotationY(south) })
  })

  it('is the middle and direction of the chord under the opening on a curve', () => {
    // At the top of the half circle the chord is level and runs east, pulled in from the arc.
    const { center, rotationY } = openingPlacement(tight, Math.PI, 0.8)
    expect(center.x).toBeCloseTo(2)
    expect(center.z).toBeCloseTo(-2 * Math.cos(0.2))
    expect(rotationY).toBeCloseTo(0)
  })

  it('turns local +x along that chord', () => {
    const { rotationY } = openingPlacement(tight, 1, 0.8)
    const from = wallPointAt(tight, 0.6)
    const to = wallPointAt(tight, 1.4)
    const turned = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), rotationY)
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    expect(turned.x).toBeCloseTo((to.x - from.x) / length)
    expect(turned.z).toBeCloseTo((to.z - from.z) / length)
  })
})
