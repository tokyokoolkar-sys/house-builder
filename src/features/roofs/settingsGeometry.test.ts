import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import type { RoofShape, Vec2 } from '../../core/types'
import { SLAB_PROUD } from '../floors/slab'
import {
  drawnStyle,
  gableLift,
  HUNG_ROOF_PROUD,
  outlineFillGeometry,
  roofGeometry,
  styleFits,
} from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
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
const tower = (patch: Partial<RoofShape> = {}) =>
  roof({
    nodes: [at(-2, 0), at(2, 0)],
    bulges: [2, 2],
    style: 'cone',
    overhangs: [0.3, 0.3],
    ...patch,
  })

function box(geometry: BufferGeometry) {
  geometry.computeBoundingBox()
  return geometry.boundingBox!
}

describe('a roof under a level above', () => {
  it('sits a flat roof on the wall tops like a slab: underside on the base, thickness upward, edge just past the wall face', () => {
    const { min, max } = box(roofGeometry(roof({ overhangs: [0, 0, 0, 0], slabThickness: 0.3 }), WALL_HEIGHT, true))
    expect(min.y).toBeCloseTo(WALL_HEIGHT, 6)
    expect(max.y).toBeCloseTo(WALL_HEIGHT + 0.3, 6)
    // Out past the wall face (0.075) by more than the upper slab's 2 mm, so no two faces share a plane.
    expect(min.x).toBeCloseTo(-(0.075 + HUNG_ROOF_PROUD), 6)
    expect(HUNG_ROOF_PROUD).toBeGreaterThan(SLAB_PROUD)
  })

  it('thickens a terrace upward only, up to the 0.5 m maximum', () => {
    const thin = box(roofGeometry(roof({ slabThickness: 0.1 }), WALL_HEIGHT, true))
    const thick = box(roofGeometry(roof({ slabThickness: 0.5 }), WALL_HEIGHT, true))
    expect(thick.min.y).toBeCloseTo(thin.min.y, 6)
    expect(thick.max.y - thin.max.y).toBeCloseTo(0.4, 6)
    expect(thick.max.y).toBeCloseTo(WALL_HEIGHT + 0.5, 6)
  })

  it('keeps a flat roof on a top level sitting on the wall tops, flush', () => {
    const { min } = box(roofGeometry(roof({ overhangs: [0, 0, 0, 0] }), WALL_HEIGHT))
    expect(min.y).toBeCloseTo(WALL_HEIGHT, 6)
    expect(min.x).toBeCloseTo(-0.075, 6)
  })

  it('leaves gables and cones where they were', () => {
    const plain = box(roofGeometry(roof({ style: 'gable' })))
    const under = box(roofGeometry(roof({ style: 'gable' }), WALL_HEIGHT, true))
    expect(under.min.y).toBe(plain.min.y)
  })
})

describe('roof settings', () => {
  it('moves and thickens a flat slab and sets its reach', () => {
    const { min, max } = box(roofGeometry(roof({ baseOffset: -0.5, slabThickness: 0.4, overhangs: [1, 1, 1, 1] })))
    expect(min.y).toBeCloseTo(WALL_HEIGHT - 0.5, 5)
    expect(max.y).toBeCloseTo(WALL_HEIGHT - 0.1, 5)
    // The overhang is measured from the outer wall face: an overhang of 1 reaches 1.075 from the outline.
    expect(min.x).toBeCloseTo(-1.075, 5)
    expect(max.z).toBeCloseTo(4.075, 5)
  })

  it('lifts a whole gable by the base offset and reaches out by the overhang', () => {
    const plain = box(roofGeometry(roof({ style: 'gable', overhangs: [0.6, 0.6, 0.6, 0.6] })))
    const raised = box(roofGeometry(roof({ style: 'gable', overhangs: [0.6, 0.6, 0.6, 0.6], baseOffset: 0.8 })))
    expect(raised.max.y - plain.max.y).toBeCloseTo(0.8, 5)
    expect(raised.min.y - plain.min.y).toBeCloseTo(0.8, 5)
    expect(plain.min.x).toBeCloseTo(-(0.6 + 0.075), 5)
    expect(plain.max.y).toBeCloseTo(WALL_HEIGHT + 1.5 * Math.tan((35 * Math.PI) / 180) + gableLift(35), 5)
  })

  it('puts the preview fill on the roof base', () => {
    expect(box(outlineFillGeometry(roof().nodes, [0, 0, 0, 0], 1)).max.y).toBeCloseTo(WALL_HEIGHT + 1.005, 5)
  })
})

describe('round roofs', () => {
  it('keeps every point of a flat round slab edge on the overhung circle', () => {
    const positions = roofGeometry(tower({ style: 'flat', overhangs: [0.5, 0.5] })).getAttribute('position')
    const radii = new Set<string>()
    let farthest = 0
    for (let i = 0; i < positions.count; i++) {
      const radius = Math.hypot(positions.getX(i), positions.getZ(i))
      farthest = Math.max(farthest, radius)
      radii.add(radius.toFixed(1))
    }
    // A 2 m radius plus the 0.5 overhang and the 0.075 m from the outline to the outer wall face.
    expect([...radii]).toEqual(['2.6'])
    expect(farthest).toBeCloseTo(2.575, 2)
  })

  it('draws a cone from the overhung circle at the base to the apex over the centre', () => {
    const geometry = roofGeometry(tower({ pitchDeg: 45, overhangs: [0.5, 0.5] }))
    const { min, max } = box(geometry)
    expect(min.y).toBeCloseTo(WALL_HEIGHT, 5)
    expect(max.y).toBeCloseTo(WALL_HEIGHT + 2.575, 5)
    expect(max.x).toBeCloseTo(2.575, 5)
    expect(min.z).toBeCloseTo(-2.575, 2)
  })

  it('turns the cone surface up and its underside down', () => {
    const geometry = roofGeometry(tower({ pitchDeg: 45 }))
    const positions = geometry.getAttribute('position')
    const normals = geometry.getAttribute('normal')
    let up = 0
    let down = 0
    for (let i = 0; i < positions.count; i += 3) {
      if (normals.getY(i) > 0.7) up++
      if (normals.getY(i) < -0.99) down++
    }
    expect(up).toBe(positions.count / 6)
    expect(down).toBe(positions.count / 6)
    expect(up).toBeGreaterThanOrEqual(48)
  })

  it('draws a cone that is no longer round as a slab', () => {
    expect(drawnStyle(tower({ bulges: [2, 1] }))).toBe('flat')
  })
})

describe('styleFits', () => {
  it('offers gable on straight rectangles and cone on circles only', () => {
    const rectangle = roof()
    const round = tower()
    expect(styleFits('gable', rectangle.nodes, rectangle.bulges)).toBe(true)
    expect(styleFits('cone', rectangle.nodes, rectangle.bulges)).toBe(false)
    expect(styleFits('gable', rectangle.nodes, [0.5, 0, 0, 0])).toBe(false)
    expect(styleFits('cone', round.nodes, round.bulges)).toBe(true)
    expect(styleFits('flat', round.nodes, round.bulges)).toBe(true)
  })
})
