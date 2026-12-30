import { describe, expect, it } from 'vitest'
import { alongLine, DEGREE_STEPS, gripOn, METRE_STEPS, snapValue, type Point3 } from './arrowMath'

describe('alongLine', () => {
  it('finds where a ray passes closest to an upright line', () => {
    // A ray along -z at height 2 crosses the line x = 0, z = 0 going up.
    const t = alongLine({ x: 0, y: 2, z: 10 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
    expect(t).toBeCloseTo(2, 9)
  })

  it('measures in units of the direction given', () => {
    const t = alongLine({ x: 0, y: 2, z: 10 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 2, z: 0 })
    expect(t).toBeCloseTo(1, 9)
  })

  it('works on a slanted line and a ray that misses it', () => {
    const t = alongLine({ x: 3, y: 5, z: 1 }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })
    expect(t).toBeCloseTo(3, 9)
  })

  it('cannot say when the ray runs along the line', () => {
    expect(alongLine({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 2, y: 0, z: 0 })).toBeNull()
  })
})

describe('gripOn', () => {
  const OUT = { x: 0, y: 0, z: 1 }
  const AT = { x: 0, y: 0, z: 0 }
  const DEG = Math.PI / 180
  /** An eye 7 m away from the arrow at AT, so many degrees above it and in front of the wall it points out of. */
  const eye = (degrees: number) => {
    const [sin, cos] = [Math.sin(degrees * DEG), Math.cos(degrees * DEG)]
    const up = { x: 0, y: cos, z: -sin }
    // The ray through a point so many metres right of AT and above it on the screen, 7 m from the eye.
    const ray = (right: number, above: number) => {
      const to = { x: right, y: above * cos - 7 * sin, z: -above * sin - 7 * cos }
      const length = Math.hypot(to.x, to.y, to.z)
      return { origin: { x: 0, y: 7 * sin, z: 7 * cos }, direction: { x: to.x / length, y: to.y / length, z: to.z / length } }
    }
    return { up, ray }
  }
  const pulled = (degrees: number, right: number, above: number, direction: Point3 = OUT) => {
    const { up, ray } = eye(degrees)
    return gripOn(ray(0, 0), AT, direction, up)!(ray(right, above))!
  }

  it('from the side it follows the pointer: the place on its line under it', () => {
    const { ray } = eye(50)
    const at = ray(0, -0.3)
    expect(pulled(50, 0, -0.3)).toBeCloseTo(alongLine(at.origin, at.direction, AT, OUT)!, 9)
  })

  it.each([25, 12, 3, 0.01])('at %s degrees from the line of sight, down pulls out and up pushes in, twice as far as the pointer goes', (degrees) => {
    expect(pulled(degrees, 0, -0.1)).toBeCloseTo(0.2, 6)
    expect(pulled(degrees, 0, 0.1)).toBeCloseTo(-0.2, 6)
    // Across the way it points it does nothing.
    expect(pulled(degrees, 0.3, 0)).toBeCloseTo(0, 6)
  })

  it('has about the same pace on both sides of the change', () => {
    expect(pulled(30.1, 0, -0.02) / pulled(29.9, 0, -0.02)).toBeCloseTo(1, 1)
  })

  it('an upright arrow seen from nearly above is pulled up the screen, one that points down is pulled down', () => {
    for (const degrees of [78, 87]) {
      expect(pulled(degrees, 0, 0.1, { x: 0, y: 1, z: 0 })).toBeCloseTo(0.2, 6)
      expect(pulled(degrees, 0, 0.1, { x: 0, y: -1, z: 0 })).toBeCloseTo(-0.2, 6)
    }
  })

  it('has no grip on an arrow seen exactly from its end', () => {
    const { up, ray } = eye(0)
    expect(gripOn(ray(0, 0), AT, OUT, up)).toBeNull()
  })
})

describe('snapValue', () => {
  const metres = { min: 0, max: 1, ...METRE_STEPS }

  it('snaps to 5 cm, or to 1 cm with Shift', () => {
    expect(snapValue(0.33, metres)).toBe(0.35)
    expect(snapValue(0.33, metres, true)).toBe(0.33)
    expect(snapValue(0.1 + 0.2, metres)).toBe(0.3)
  })

  it('holds the value in its range', () => {
    expect(snapValue(-0.4, metres)).toBe(0)
    expect(snapValue(1.7, metres)).toBe(1)
    expect(Object.is(snapValue(-0.001, metres), -0)).toBe(false)
  })

  it('snaps degrees to whole ones, or tenths with Shift', () => {
    const pitch = { min: 15, max: 60, ...DEGREE_STEPS }
    expect(snapValue(35.4, pitch)).toBe(35)
    expect(snapValue(35.44, pitch, true)).toBe(35.4)
    expect(snapValue(5, pitch)).toBe(15)
  })
})
