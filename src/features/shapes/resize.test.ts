import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { OFF_LOT } from '../../core/pullEdge'
import type { FreeShape, FreeShapeKind } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { arrowNames, arrowValue, radiusAlong, resizedShape, shapeArrows, type ShapeArrowName } from './resize'

const plaster = { kind: 'plaster', color: 'chalk' } as const
const SIDES: ShapeArrowName[] = ['side:x+', 'side:x-', 'side:z+', 'side:z-']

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
const arrow = (s: FreeShape, name: ShapeArrowName) => shapeArrows(doc, s).find((one) => one.name === name)!
const close = (actual: Point3, [x, y, z]: [number, number, number]) => {
  expect(actual.x).toBeCloseTo(x, 9)
  expect(actual.y).toBeCloseTo(y, 9)
  expect(actual.z).toBeCloseTo(z, 9)
}
const resized = (s: FreeShape, name: ShapeArrowName, size: number) => {
  const next = resizedShape(doc, s, name, size)
  if (typeof next === 'string') throw new Error(next)
  return next
}

describe('which arrows a shape has', () => {
  it.each<[FreeShapeKind, ShapeArrowName[]]>([
    ['box', [...SIDES, 'top']],
    ['wedge', [...SIDES, 'top']],
    ['cylinder', ['radius', 'top']],
    ['cone', ['radius', 'top']],
    ['sphere', ['radius']],
    ['prism', []],
  ])('gives a %s its own', (kind, names) => {
    expect(arrowNames(shape({ kind }))).toEqual(names)
  })

  // v57: its card typed these two, and it has none now.
  it('gives an attached box its width and depth about its middle, for its sides are its wall’s to move', () => {
    expect(arrowNames(shape({ attach: { wallId: 'w', offset: 1, side: 'left' } }))).toEqual(['wide', 'deep', 'top'])
  })
})

describe('where the arrows stand', () => {
  it('puts each side arrow at the middle of its side, half way up, pointing out', () => {
    close(arrow(shape(), 'side:x+').at, [2.5, 1.5, -1])
    close(arrow(shape(), 'side:x+').direction, [1, 0, 0])
    close(arrow(shape(), 'side:x-').at, [1.5, 1.5, -1])
    close(arrow(shape(), 'side:x-').direction, [-1, 0, 0])
    close(arrow(shape(), 'side:z+').at, [2, 1.5, 0.5])
    close(arrow(shape(), 'side:z-').at, [2, 1.5, -2.5])
    close(arrow(shape(), 'side:z-').direction, [0, 0, -1])
  })

  it('puts the top arrow on top, pointing up; a wedge’s on its tall back', () => {
    close(arrow(shape(), 'top').at, [2, 2.5, -1])
    close(arrow(shape(), 'top').direction, [0, 1, 0])
    close(arrow(shape({ kind: 'wedge' }), 'top').at, [2, 2.5, -2.5])
  })

  it('puts a round shape’s radius arrow on its +x side, half way up', () => {
    close(arrow(shape({ kind: 'cylinder' }), 'radius').at, [2.5, 1.5, -1])
    close(arrow(shape({ kind: 'cylinder' }), 'radius').direction, [1, 0, 0])
  })

  it('turns them with the shape', () => {
    // A quarter of yaw turns local +x to -z.
    const turned = shape({ rotation: { yaw: Math.PI / 2, pitch: 0, roll: 0 } })
    close(arrow(turned, 'side:x+').at, [2, 1.5, -1.5])
    close(arrow(turned, 'side:x+').direction, [0, 0, -1])
  })

  it('stands them on the sides of the tipped box when it is pitched', () => {
    // Pitched a quarter, the top tips forward to +z: the top arrow lies along +z from the bottom centre.
    const tipped = shape({ rotation: { yaw: 0, pitch: Math.PI / 2, roll: 0 } })
    close(arrow(tipped, 'top').at, [2, 0.5, 1])
    close(arrow(tipped, 'top').direction, [0, 0, 1])
    close(arrow(tipped, 'side:z+').direction, [0, -1, 0])
  })
})

describe('what an arrow drags', () => {
  it('reads the width, the depth, the height or the diameter', () => {
    const s = shape()
    expect(SIDES.map((name) => arrowValue(s, name))).toEqual([1, 1, 3, 3])
    expect(arrowValue(s, 'top')).toBe(2)
    expect(arrowValue(shape({ kind: 'sphere', size: { x: 1.5, y: 1.5, z: 1.5 } }), 'radius')).toBe(1.5)
  })

  it('grows a diameter by twice the pull', () => {
    expect(radiusAlong(0.25, 1)).toBe(1.5)
  })
})

describe('pulling a side', () => {
  it('moves that side only: the one across stays, so the centre moves half the change', () => {
    const wider = resized(shape(), 'side:x+', 1.5)
    expect(wider).toMatchObject({ at: { x: 2.25, z: -1 }, lift: 0.5, size: { x: 1.5, y: 2, z: 3 } })
    expect(wider.at.x - wider.size.x / 2).toBe(1.5)
    const left = resized(shape(), 'side:x-', 1.5)
    expect(left.at).toEqual({ x: 1.75, z: -1 })
    expect(left.at.x + left.size.x / 2).toBe(2.5)
  })

  it('works in when pulled in, and along z', () => {
    const shallower = resized(shape(), 'side:z+', 2)
    expect(shallower.at).toEqual({ x: 2, z: -1.5 })
    expect(shallower.at.z - shallower.size.z / 2).toBe(-2.5)
  })

  it('moves the centre along the turned side', () => {
    const turned = shape({ rotation: { yaw: Math.PI / 2, pitch: 0, roll: 0 } })
    // Its +x side faces -z now.
    expect(resized(turned, 'side:x+', 2)).toMatchObject({ at: { x: 2, z: -1.5 }, size: { x: 2 } })
  })

  it('refuses a centre off the lot with the placing message', () => {
    expect(resizedShape(doc, shape({ at: { x: 11.8, z: 0 } }), 'side:x+', 1.5)).toBe(OFF_LOT)
  })

  it('lifts a box rolled onto its side when its upper side is pulled, and holds it on the floor the other way', () => {
    // Rolled a quarter, local +x points up.
    const rolled = shape({ lift: 0.2, rotation: { yaw: 0, pitch: 0, roll: Math.PI / 2 } })
    const up = resized(rolled, 'side:x+', 2)
    expect(up.lift).toBeCloseTo(0.7, 9)
    expect(up.at).toEqual(rolled.at)
    // Pulling the lower side down would take the bottom 0.3 m under the floor: it stays on it.
    expect(resized(rolled, 'side:x-', 2).lift).toBe(0)
  })
})

describe('the top and the radius', () => {
  it('changes the height alone: the bottom stays', () => {
    expect(resized(shape(), 'top', 3)).toEqual({ ...shape(), size: { x: 1, y: 3, z: 3 } })
  })

  it('sizes a cylinder’s width and depth together, its centre staying', () => {
    const cylinder = shape({ kind: 'cylinder', size: { x: 1, y: 2, z: 1 } })
    expect(resized(cylinder, 'radius', 2)).toEqual({ ...cylinder, size: { x: 2, y: 2, z: 2 } })
    expect(resized({ ...cylinder, size: { x: 1, y: 3, z: 1 } }, 'radius', 2).size).toEqual({ x: 2, y: 3, z: 2 })
  })

  it('sizes a sphere all three ways, from its bottom', () => {
    const ball = shape({ kind: 'sphere', size: { x: 1, y: 1, z: 1 } })
    expect(resized(ball, 'radius', 1.6)).toEqual({ ...ball, size: { x: 1.6, y: 1.6, z: 1.6 } })
  })
})
