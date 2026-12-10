import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Vec2 } from '../../core/types'
import { closingError, roofSnapPoints, snapInHouse, TWO_POINT_MESSAGE } from './draft'

const at = (x: number, z: number): Vec2 => ({ x, z })
/** A 0.3 m reach, as the column catch always had. */
const SNAP = { radius: 0.3, y: 0 }

/** A half circle of radius 2 from (-2, 0) over (0, -2) to (2, 0), and one column. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: at(-2, 0),
    b: at(2, 0),
    bulge: 2,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  doc.columns.c = {
    id: 'c',
    levelId: 'ground',
    at: at(5.2, 5.2),
    section: 'square',
    width: 0.2,
    height: 3,
    finish: { kind: 'metal', color: '#6e757d' },
  }
  return doc
}

describe('snapping in a house', () => {
  it('takes a column centre within 0.3 m before the grid', () => {
    expect(snapInHouse(at(5.05, 5.1), house(), 'ground', SNAP)).toEqual(at(5.2, 5.2))
  })

  it("takes a curved wall's midpoint before the closest point of the curve", () => {
    const point = snapInHouse(at(0.2, -2), house(), 'ground', SNAP)
    expect(point.x).toBeCloseTo(0, 9)
    expect(point.z).toBeCloseTo(-2, 9)
  })

  it('takes the closest point of a curved wall before the grid', () => {
    const point = snapInHouse(at(1.5, -1.5), house(), 'ground', SNAP)
    expect(Math.hypot(point.x, point.z)).toBeCloseTo(2, 9)
    expect(point.x).toBeCloseTo(Math.SQRT2, 9)
  })

  it('falls back to the grid away from everything', () => {
    expect(snapInHouse(at(7.3, 7.3), house(), 'ground', SNAP)).toEqual(at(7.5, 7.5))
  })
})

describe('closingError on round outlines', () => {
  it('lets two curved edges close as a flat roof or a cone', () => {
    expect(closingError([at(-2, 0), at(2, 0)], 'flat', [2, 2])).toBeNull()
    expect(closingError([at(-2, 0), at(2, 0)], 'cone', [2, 2])).toBeNull()
  })

  it('refuses two points with a straight edge', () => {
    expect(closingError([at(-2, 0), at(2, 0)], 'flat', [2, 0])).toBe(TWO_POINT_MESSAGE)
  })
})

describe('roof snapping on one level', () => {
  it('ignores walls and columns on other levels', () => {
    const doc = house()
    doc.levels.push({ id: 'upper', height: 3 })
    doc.walls.w.levelId = 'upper'
    doc.columns.c.levelId = 'upper'
    expect(roofSnapPoints(doc, 'ground')).toEqual([])
    expect(snapInHouse(at(5.05, 5.1), doc, 'ground', SNAP)).toEqual(at(5, 5))
    expect(snapInHouse(at(5.05, 5.1), doc, 'upper', SNAP)).toEqual(at(5.2, 5.2))
  })
})
