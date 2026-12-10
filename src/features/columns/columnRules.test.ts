import { describe, expect, it } from 'vitest'
import { COLUMN_HEIGHT_MAX, COLUMN_HEIGHT_MIN, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, WALL_CUT_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Vec2 } from '../../core/types'
import {
  clampColumnHeight,
  clampColumnWidth,
  snapColumnPoint,
  stepColumnHeight,
  stepColumnWidth,
  visibleHeight,
  widthAlong,
} from './columnRules'

const at = (x: number, z: number): Vec2 => ({ x, z })
const GROUND = 'ground'
/** A 0.3 m reach, as the wall-end snap always had. */
const SNAP = { radius: 0.3, y: 0 }

function docWithWall(a: Vec2, b: Vec2): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w1 = {
    id: 'w1',
    levelId: 'ground',
    a,
    b,
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  return doc
}

describe('snapColumnPoint', () => {
  it('snaps to a wall end within 0.3 m before the grid', () => {
    // The grid would give (1, 0); the wall end is about 0.28 m from the pointer.
    const doc = docWithWall(at(1.4, 0.4), at(5, 5))
    expect(snapColumnPoint(at(1.2, 0.2), doc, GROUND, 0.2, SNAP)).toEqual(at(1.4, 0.4))
  })

  it('also snaps to the far end of a wall', () => {
    const doc = docWithWall(at(-4, -4), at(1.4, 0.4))
    expect(snapColumnPoint(at(1.2, 0.2), doc, GROUND, 0.2, SNAP)).toEqual(at(1.4, 0.4))
  })

  it('falls back to the 0.5 m grid when the nearest wall end is outside the radius', () => {
    const doc = docWithWall(at(1.4, 0.4 + 0.35), at(5, 5))
    expect(snapColumnPoint(at(1.2, 0.2), doc, GROUND, 0.2, SNAP)).toEqual(at(1, 0))
  })

  it('rounds to the 0.5 m grid when there are no walls', () => {
    expect(snapColumnPoint(at(0.74, -0.26), emptyDoc(), GROUND, 0.2, SNAP)).toEqual(at(0.5, -0.5))
    expect(snapColumnPoint(at(0.76, 1.24), emptyDoc(), GROUND, 0.2, SNAP)).toEqual(at(1, 1))
  })

  it('clamps to the lot', () => {
    expect(snapColumnPoint(at(15, -20), emptyDoc(), GROUND, 0.2, SNAP)).toEqual(at(12, -12))
  })
})

describe('column dimension clamps', () => {
  it('clamps width to 0.1..0.6 and height to 0.5..6', () => {
    expect(clampColumnWidth(0.01)).toBe(COLUMN_WIDTH_MIN)
    expect(clampColumnWidth(9)).toBe(COLUMN_WIDTH_MAX)
    expect(clampColumnHeight(0)).toBe(COLUMN_HEIGHT_MIN)
    expect(clampColumnHeight(60)).toBe(COLUMN_HEIGHT_MAX)
  })

  it('steps width by 0.05 and height by 0.1 without float drift', () => {
    expect(stepColumnWidth(0.2, 1)).toBe(0.25)
    expect(stepColumnWidth(0.2, -1)).toBe(0.15)
    expect(stepColumnHeight(3, 1)).toBe(3.1)
    expect(stepColumnHeight(3, -1)).toBe(2.9)
  })

  it('stops stepping at the limits', () => {
    expect(stepColumnWidth(COLUMN_WIDTH_MAX, 1)).toBe(COLUMN_WIDTH_MAX)
    expect(stepColumnWidth(COLUMN_WIDTH_MIN, -1)).toBe(COLUMN_WIDTH_MIN)
    expect(stepColumnHeight(COLUMN_HEIGHT_MAX, 1)).toBe(COLUMN_HEIGHT_MAX)
    expect(stepColumnHeight(COLUMN_HEIGHT_MIN, -1)).toBe(COLUMN_HEIGHT_MIN)
  })
})

describe('widthAlong', () => {
  it('grows by twice the pull, because the centre stays and both sides move', () => {
    expect(widthAlong(0.2, 0.1)).toBeCloseTo(0.4)
    expect(widthAlong(0.4, -0.05)).toBeCloseTo(0.3)
  })
})

describe('visibleHeight', () => {
  it('is the full height except under the down cutaway', () => {
    expect(visibleHeight(3, 'up', true)).toBe(3)
    expect(visibleHeight(3, 'cutaway', true)).toBe(3)
    expect(visibleHeight(3, 'down', true)).toBe(WALL_CUT_HEIGHT)
  })

  it('never makes a short column taller under the down cutaway', () => {
    expect(visibleHeight(0.2, 'down', true)).toBe(0.2)
  })
})

describe('columns on one level', () => {
  it('snaps only to wall ends on the given level', () => {
    const doc = docWithWall(at(1.4, 0.4), at(5, 5))
    doc.levels.push({ id: 'upper', height: 3 })
    doc.walls.w1.levelId = 'upper'
    expect(snapColumnPoint(at(1.2, 0.2), doc, GROUND, 0.2, SNAP)).toEqual(at(1, 0))
    expect(snapColumnPoint(at(1.2, 0.2), doc, 'upper', 0.2, SNAP)).toEqual(at(1.4, 0.4))
  })

  it('stays whole under the down cutaway when it is on another level', () => {
    expect(visibleHeight(3, 'down', false)).toBe(3)
  })
})

describe('a column beside a wall face (SPEC v11 Q2f)', () => {
  it('stands with its side flush to the face, 0.2 m wide', () => {
    // The wall lies along x at z = 0: its faces are 7.5 cm either side, so a 0.2 m column's centre sits 17.5 cm out.
    const doc = docWithWall(at(0, 0), at(4, 0))
    const flush = snapColumnPoint(at(2.05, 0.2), doc, GROUND, 0.2, SNAP)
    expect(flush.x).toBeCloseTo(2, 9)
    expect(flush.z).toBeCloseTo(0.175, 9)
  })
})
