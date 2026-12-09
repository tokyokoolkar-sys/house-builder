import { Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { FreeShape, HouseDoc } from '../../core/types'
import { shapePose } from './geometry'
import { angleOnRing, RING_MARGIN, ringAxes, ringBasis, ringPoint, shapeRings, turnedShape, wrapAngle, type TurnAxis } from './rings'

const plaster = { kind: 'plaster', color: 'chalk' } as const

/** A 1 × 2 × 3 box (width, height, depth) at (2, -1), lifted 0.5 m. */
function shape(patch: Partial<FreeShape> = {}): FreeShape {
  return {
    id: 's',
    levelId: 'ground',
    kind: 'box',
    mode: 'solid',
    at: { x: 2, z: -1 },
    lift: 0.5,
    size: { x: 1, y: 2, z: 3 },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: plaster,
    ...patch,
  }
}

const doc = emptyDoc()
const ring = (s: FreeShape, axis: TurnAxis, house: HouseDoc = doc) => shapeRings(house, s).find((one) => one.axis === axis)!
const closeTo = (actual: { x: number; y: number; z: number }, [x, y, z]: [number, number, number]) => {
  expect(actual.x).toBeCloseTo(x, 9)
  expect(actual.y).toBeCloseTo(y, 9)
  expect(actual.z).toBeCloseTo(z, 9)
}
const attach = { wallId: 'w', offset: 1, side: 'left' } as const

describe('which rings a shape has', () => {
  it('turns a free shape all three ways', () => {
    expect(ringAxes(shape())).toEqual(['yaw', 'pitch', 'roll'])
    expect(ringAxes(shape({ kind: 'prism', outline: [] }))).toEqual(['yaw', 'pitch', 'roll'])
  })

  it('leaves the yaw of an attached box to its wall, and an attached prism no ring at all', () => {
    expect(ringAxes(shape({ attach }))).toEqual(['pitch', 'roll'])
    expect(ringAxes(shape({ kind: 'prism', attach }))).toEqual([])
  })
})

describe('where the rings lie', () => {
  it('rings the middle of the posed shape, half its box’s diagonal and a margin out', () => {
    for (const { centre, radius } of shapeRings(doc, shape())) {
      closeTo(centre, [2, 1.5, -1])
      expect(radius).toBeCloseTo(Math.hypot(1, 2, 3) / 2 + RING_MARGIN, 9)
    }
    // Pitched a quarter, the middle tips forward to +z, a metre from the bottom centre.
    closeTo(ring(shape({ rotation: { yaw: 0, pitch: Math.PI / 2, roll: 0 } }), 'yaw').centre, [2, 0.5, 0])
  })

  it('lies across up for yaw, the turned x for pitch and the turned and tipped z for roll', () => {
    closeTo(ring(shape(), 'yaw').normal, [0, 1, 0])
    closeTo(ring(shape(), 'pitch').normal, [1, 0, 0])
    closeTo(ring(shape(), 'roll').normal, [0, 0, 1])
    const turned = shape({ rotation: { yaw: Math.PI / 2, pitch: Math.PI / 2, roll: 0.3 } })
    closeTo(ring(turned, 'pitch').normal, [0, 0, -1])
    closeTo(ring(turned, 'roll').normal, [0, -1, 0])
  })

  it('takes an attached shape’s yaw from its wall', () => {
    const house = emptyDoc()
    house.walls.w = { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 0, z: 4 }, bulge: 0, finish: { left: plaster, right: plaster } }
    // The wall runs along +z, so the box's own x does too, whatever its stored yaw.
    closeTo(ring(shape({ attach }), 'pitch', house).normal, [0, 0, 1])
  })
})

/** The turn by `angle` about an axis through a point. */
function turnAbout(axis: { x: number; y: number; z: number }, angle: number, pivot: Vector3): Matrix4 {
  return new Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(new Matrix4().makeRotationAxis(new Vector3(axis.x, axis.y, axis.z), angle))
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
}

describe('turning by a ring', () => {
  it.each<TurnAxis>(['yaw', 'pitch', 'roll'])('turns the shape about the %s ring’s axis, through its bottom centre', (axis) => {
    const s = shape({ rotation: { yaw: 0.4, pitch: -0.3, roll: 0.25 } })
    const pose = shapePose(doc, s)
    const expected = turnAbout(ring(s, axis).normal, 0.5, new Vector3().setFromMatrixPosition(pose)).multiply(pose)
    const actual = shapePose(doc, turnedShape(s, axis, 0.5))
    actual.elements.forEach((value, i) => expect(value).toBeCloseTo(expected.elements[i], 9))
  })

  it('adds to that angle alone, kept within half a turn either way', () => {
    const s = shape({ rotation: { yaw: 3, pitch: 0.1, roll: 0.2 } })
    expect(turnedShape(s, 'roll', 0.5).rotation).toEqual({ yaw: 3, pitch: 0.1, roll: 0.7 })
    expect(turnedShape(s, 'yaw', 0.5).rotation.yaw).toBeCloseTo(3.5 - Math.PI * 2, 12)
  })

  it('keeps an angle already in range exactly, and wraps the rest into (-π, π]', () => {
    for (const angle of [0, 0.3, -2.9, Math.PI]) expect(wrapAngle(angle)).toBe(angle)
    expect(wrapAngle(-Math.PI)).toBe(Math.PI)
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 12)
    expect(Object.is(wrapAngle(-0), 0)).toBe(true)
  })
})

describe('a point on a ring', () => {
  it('goes round right-handed about the ring’s axis, and reads back the angle it is at', () => {
    for (const axis of ['yaw', 'pitch', 'roll'] as const) {
      const one = ring(shape({ rotation: { yaw: 0.7, pitch: 0.2, roll: 0 } }), axis)
      const basis = ringBasis(one.normal)
      const centre = new Vector3(one.centre.x, one.centre.y, one.centre.z)
      const quarter = ringPoint(one, basis, 0).sub(centre).applyAxisAngle(new Vector3(one.normal.x, one.normal.y, one.normal.z), Math.PI / 2).add(centre)
      closeTo(ringPoint(one, basis, Math.PI / 2), [quarter.x, quarter.y, quarter.z])
      expect(angleOnRing(one, basis, ringPoint(one, basis, 2))).toBeCloseTo(2, 9)
    }
  })
})
