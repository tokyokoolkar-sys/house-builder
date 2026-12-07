import { describe, expect, it } from 'vitest'
import { extractGroup } from '../../core/group'
import { emptyDoc } from '../../core/doc'
import { docWith } from '../../features/walls/testDocs'
import { allInside, nearPath, rectOf, ringOf, snapOffset, turnAngle, turnDegrees } from './math'

describe('snapOffset', () => {
  it('snaps both ways to 0.05 m, or 0.01 m with Shift', () => {
    expect(snapOffset({ x: 1.234, z: -0.526 }, false)).toEqual({ x: 1.25, z: -0.55 })
    expect(snapOffset({ x: 1.234, z: -0.526 }, true)).toEqual({ x: 1.23, z: -0.53 })
  })

  it('never gives -0, so a zero move can be told apart', () => {
    expect(Object.is(snapOffset({ x: -0.001, z: 0 }, false).x, 0)).toBe(true)
  })
})

describe('turnAngle', () => {
  const centre = { x: 1, z: 1 }
  it('is positive from +x toward +z, as placePoint turns', () => {
    expect(turnAngle(centre, { x: 3, z: 1 }, { x: 1, z: 3 })).toBeCloseTo(Math.PI / 2)
    expect(turnAngle(centre, { x: 1, z: 3 }, { x: 3, z: 1 })).toBeCloseTo(-Math.PI / 2)
  })

  it('takes the short way round past the back', () => {
    // from 170° to -170° is +20°
    const at = (deg: number) => ({ x: 1 + Math.cos((deg * Math.PI) / 180), z: 1 + Math.sin((deg * Math.PI) / 180) })
    expect(turnAngle(centre, at(170), at(-170))).toBeCloseTo((20 * Math.PI) / 180)
  })
})

describe('turnDegrees', () => {
  const rad = (deg: number) => (deg * Math.PI) / 180
  it('steps 15°, 0.1° with Shift, and 90° for quarter-only groups even with Shift', () => {
    expect(turnDegrees(rad(52), false, false)).toBe(45)
    expect(turnDegrees(rad(52.34), true, false)).toBe(52.3)
    expect(turnDegrees(rad(52), false, true)).toBe(90)
    expect(turnDegrees(rad(40), true, true)).toBe(0)
  })
})

describe('ringOf', () => {
  it('circles the footprint with 0.4 m to spare, on the floor of the lowest level', () => {
    const doc = docWith({ low: [0, 0, 6, 0], high: [0, 8, 6, 8] })
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.high.levelId = 'up'
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 'high' }, { kind: 'wall', id: 'low' }])
    // 6 × 8 box: half diagonal 5
    expect(ringOf(doc, clip)).toEqual({ centre: { x: 3, z: 4 }, radius: 5.4, y: 0 })
    const upper = extractGroup(doc, [{ kind: 'wall', id: 'high' }]).clip
    expect(ringOf(doc, upper)?.y).toBeCloseTo(3.2, 0)
  })

  it('is not there for a group of nothing', () => {
    expect(ringOf(emptyDoc(), extractGroup(emptyDoc(), []).clip)).toBeNull()
  })
})

describe('screen rectangle', () => {
  const rect = rectOf({ x: 50, y: 60 }, { x: 10, y: 20 })
  it('is the same whichever corner was pressed', () => {
    expect(rect).toEqual({ left: 10, top: 20, right: 50, bottom: 60 })
  })

  it('holds an object only when every point is inside and in front of the camera', () => {
    expect(allInside(rect, [{ x: 10, y: 20 }, { x: 50, y: 60 }])).toBe(true)
    expect(allInside(rect, [{ x: 30, y: 30 }, { x: 51, y: 30 }])).toBe(false)
    expect(allInside(rect, [{ x: 30, y: 30 }, null])).toBe(false)
    expect(allInside(rect, [])).toBe(false)
  })
})

describe('nearPath', () => {
  const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }, null, { x: 100, y: 100 }]
  it('measures to the segments, not only the points', () => {
    expect(nearPath({ x: 50, y: 7 }, path, 8)).toBe(true)
    expect(nearPath({ x: 50, y: 9 }, path, 8)).toBe(false)
  })

  it('draws nothing across a point behind the camera', () => {
    expect(nearPath({ x: 100, y: 50 }, path, 8)).toBe(false)
  })
})
