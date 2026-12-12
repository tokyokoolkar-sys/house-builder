import { describe, expect, it } from 'vitest'
import { SNAP_RADIUS } from '../../core/constants'
import type { Vec2, Wall } from '../../core/types'
import { addNode, closingError, closesShape, CROSSING_MESSAGE, GABLE_MESSAGE, snapRoofPoint, wallSnapPoints } from './draft'
import { LOT_DEFAULT } from '../../core/constants'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]

describe('wallSnapPoints', () => {
  const wall = (bulge: number): Wall => ({
    id: 'w', levelId: 'ground',
    a: at(0, 0),
    b: at(4, 0),
    bulge,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  })

  it('adds only the ends of a straight wall', () => {
    expect(wallSnapPoints(wall(0))).toEqual([at(0, 0), at(4, 0)])
  })

  it('adds the ends and the arc midpoint of a curved wall', () => {
    const points = wallSnapPoints(wall(1))
    expect(points).toHaveLength(3)
    expect(points.slice(0, 2)).toEqual([at(0, 0), at(4, 0)])
    // A sagitta of 1 m on a 4 m chord: the arc's midpoint sits 1 m off the chord, at x = 2.
    const [, , mid] = points
    expect(mid.x).toBeCloseTo(2)
    expect(Math.abs(mid.z)).toBeCloseTo(1)
  })
})

describe('addNode', () => {
  it('appends a new point', () => {
    expect(addNode([at(0, 0)], at(4, 0))).toEqual([at(0, 0), at(4, 0)])
  })

  it('ignores a click on the same spot as the last node', () => {
    const nodes = [at(0, 0), at(4, 0)]
    expect(addNode(nodes, at(4, 0))).toBe(nodes)
  })
})

describe('closesShape', () => {
  const triangle = [at(0, 0), at(4, 0), at(0, 4)]

  it('closes when the pointer is on the first node with at least 3 nodes', () => {
    expect(closesShape(triangle, at(0.1, 0))).toBe(true)
  })

  it('does not close with fewer than 3 nodes', () => {
    expect(closesShape([at(0, 0), at(4, 0)], at(0, 0))).toBe(false)
  })

  it('does not close when the pointer is outside the snap radius of the first node', () => {
    expect(closesShape(triangle, at(SNAP_RADIUS + 0.1, 0))).toBe(false)
  })
})

describe('closingError', () => {
  it('lets a triangle close as a flat roof', () => {
    expect(closingError([at(0, 0), at(4, 0), at(0, 4)], 'flat')).toBeNull()
  })

  it('refuses an outline that crosses itself, in either style', () => {
    const bowtie = [at(0, 0), at(4, 3), at(4, 0), at(0, 3)]
    expect(closingError(bowtie, 'flat')).toBe(CROSSING_MESSAGE)
    expect(closingError(bowtie, 'gable')).toBe(CROSSING_MESSAGE)
  })

  it('refuses a gable on anything but a rectangle', () => {
    expect(closingError([at(0, 0), at(4, 0), at(0, 4)], 'gable')).toBe(GABLE_MESSAGE)
    expect(closingError([at(0, 0), at(4, 0), at(3, 3), at(1, 3)], 'gable')).toBe(GABLE_MESSAGE)
  })

  it('lets a gable close on a rectangle', () => {
    expect(closingError(rectangle, 'gable')).toBeNull()
  })
})

describe('snapRoofPoint', () => {
  it('snaps to a wall corner within the snap radius first', () => {
    expect(snapRoofPoint(LOT24, at(2.9, 0.1), [at(3, 0)])).toEqual(at(3, 0))
  })

  it('otherwise snaps to the 0.5 m grid', () => {
    expect(snapRoofPoint(LOT24, at(1.3, -2.2), [at(8, 8)])).toEqual(at(1.5, -2))
  })

  it('stays on the lot', () => {
    expect(snapRoofPoint(LOT24, at(40, -13), [])).toEqual(at(12, -12))
  })
})
