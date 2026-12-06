import { describe, expect, it } from 'vitest'
import { alongLine, DEGREE_STEPS, METRE_STEPS, snapValue } from './arrowMath'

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
