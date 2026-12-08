import { EdgesGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import type { RoofShape, Vec2 } from '../../core/types'
import { apexArrow, baseArrow, radiusArrow, ridgeArrow, sideArrow, thicknessArrow, wedgeArrow } from './arrows'
import { moveNode } from './handles'
import { roofGeometry } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roof = (patch: Partial<RoofShape>): RoofShape => ({
  id: 'r', levelId: 'ground',
  nodes: [at(0, 0), at(4, 0), at(4, 3), at(0, 3)],
  bulges: [0, 0, 0, 0],
  style: 'flat',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: '#b9ab97' },
  ends: { kind: 'plaster', color: '#a0927f' },
  ...patch,
})
const tower = roof({
  nodes: [at(-2, 0), at(2, 0)],
  bulges: [2, 2],
  style: 'cone',
})
const triangle = roof({
  nodes: [at(0, 0), at(4, 0), at(0, 4)],
  bulges: [0, 0, 0],
})

/** Shapes a drag can pass through on its way: they are drawn (red), so they must not break the scene. */
const dragged: [string, RoofShape][] = [
  ['a 2-point roof folded onto one point', moveNode(tower, 0, at(2, 0))],
  ['a triangle with two points together', moveNode(triangle, 1, at(0, 0))],
  ['a triangle flattened onto a line', moveNode(triangle, 2, at(2, 0))],
  ['a gable with two points together', moveNode(roof({ style: 'gable' }), 1, at(0, 0))],
  ['a crossed outline', moveNode(roof({}), 1, at(1, 5))],
]

describe('shapes seen only during a drag', () => {
  it.each(dragged)('draws %s without bad numbers', (_name, shape) => {
    const geometry = roofGeometry(shape)
    expect([...geometry.getAttribute('position').array].every(Number.isFinite)).toBe(true)
    // The selected roof is outlined while it is dragged.
    expect(() => new EdgesGeometry(geometry)).not.toThrow()
    expect(() =>
      [
        ...shape.nodes.map((_, i) => sideArrow(shape, i, 3)),
        ...shape.nodes.map((_, i) => wedgeArrow(shape, i, 3)),
        ridgeArrow(shape, 3),
        radiusArrow(shape, 3),
        apexArrow(shape, 3),
        baseArrow(shape, 3),
        thicknessArrow(shape, 3),
      ],
    ).not.toThrow()
  })
})
