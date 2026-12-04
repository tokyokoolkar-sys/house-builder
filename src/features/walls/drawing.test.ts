import { describe, expect, it } from 'vitest'
import { dragEnd, ghostLabel, roomSegments, snapPoint, wallSegments } from './drawing'
import { at, wall } from './testDocs'
import { wallLeftNormal } from './wallMath'

describe('snapPoint', () => {
  it('rounds to the 1 m grid', () => {
    expect(snapPoint(at(1.4, -2.6))).toEqual(at(1, -3))
  })

  it('stays on the lot', () => {
    expect(snapPoint(at(40, -13.2))).toEqual(at(12, -12))
  })
})

describe('dragEnd', () => {
  it('locks a wall to the axis the pointer has moved furthest along', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8))).toEqual(at(3, 0))
    expect(dragEnd('wall', at(0, 0), at(-1.8, -3.2))).toEqual(at(0, -3))
  })

  it('judges the axis before snapping', () => {
    expect(dragEnd('wall', at(0, 0), at(1.4, 1.45))).toEqual(at(0, 1))
  })

  it('lets a room corner move on both axes', () => {
    expect(dragEnd('room', at(0, 0), at(3.2, 1.8))).toEqual(at(3, 2))
  })

  it('clamps a release outside the lot', () => {
    expect(dragEnd('wall', at(0, 0), at(30, 2))).toEqual(at(12, 0))
  })
})

describe('segments', () => {
  it('makes one wall from start to end', () => {
    expect(wallSegments(at(0, 0), at(3, 0))).toEqual([[at(0, 0), at(3, 0)]])
  })

  it('makes nothing from a zero-length wall', () => {
    expect(wallSegments(at(1, 1), at(1, 1))).toEqual([])
  })

  it('makes the same four sides whichever corners were dragged', () => {
    const sides = [
      [at(0, 0), at(4, 0)],
      [at(4, 0), at(4, 3)],
      [at(4, 3), at(0, 3)],
      [at(0, 3), at(0, 0)],
    ]
    expect(roomSegments(at(0, 0), at(4, 3))).toEqual(sides)
    expect(roomSegments(at(4, 3), at(0, 0))).toEqual(sides)
    expect(roomSegments(at(0, 3), at(4, 0))).toEqual(sides)
  })

  it('winds a room so that the left side of every wall faces outside', () => {
    for (const [i, [a, b]] of roomSegments(at(-2, -2), at(2, 2)).entries()) {
      const left = wallLeftNormal(wall(String(i), [a.x, a.z, b.x, b.z]))
      // The room is centred on the origin, so outward is away from it.
      expect(left.x * (a.x + b.x) + left.z * (a.z + b.z)).toBeGreaterThan(0)
    }
  })

  it('makes nothing from a rectangle with no width or no depth', () => {
    expect(roomSegments(at(0, 0), at(0, 3))).toEqual([])
    expect(roomSegments(at(0, 0), at(4, 0))).toEqual([])
  })
})

describe('ghostLabel', () => {
  it('gives a wall its length', () => {
    expect(ghostLabel('wall', at(0, 0), at(0, -4))).toBe('4 m')
  })

  it('gives a room its width and depth', () => {
    expect(ghostLabel('room', at(2, 2), at(-2, -1))).toBe('4 × 3 m')
  })
})
