import { describe, expect, it } from 'vitest'
import { LOT_DEFAULT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { OFF_LOT, PULL_STOPPED } from '../../core/pullEdge'
import type { RoofShape, Vec2 } from '../../core/types'
import { CONE_MESSAGE, closingError } from './draft'
import { circleOf, isStraightRectangle } from './outline'
import { CONE_RADIUS_MIN, CONE_SMALL_MESSAGE, coneRadius, grownCone, pulledRoof, radiusPullRule, shiftedPitches } from './pull'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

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
  overhangs: [0.1, 0.2, 0.3, 0.4],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: DEFAULT_FINISH.slopes(true),
  ends: DEFAULT_FINISH.ends(true),
  ...patch,
})
const cone = (radius: number, centre = at(0, 0), patch: Partial<RoofShape> = {}) =>
  roof({
    nodes: [at(centre.x - radius, centre.z), at(centre.x + radius, centre.z)],
    bulges: [radius, radius],
    style: 'cone',
    overhangs: [0.3, 0.3],
    ...patch,
  })

describe('pulledRoof', () => {
  it('moves one edge out or in and leaves the rest of the roof as it was', () => {
    const next = pulledRoof(roof(), 0, 1, LOT24) as RoofShape
    expect(next.nodes).toEqual([at(0, -1), at(4, -1), at(4, 3), at(0, 3)])
    expect({ ...next, nodes: [], bulges: [] }).toEqual({ ...roof(), nodes: [], bulges: [] })
    expect((pulledRoof(roof(), 0, -1, LOT24) as RoofShape).nodes).toEqual([at(0, 1), at(4, 1), at(4, 3), at(0, 3)])
  })

  it('keeps every overhang and bulge with its own edge', () => {
    const shape = roof({ bulges: [0, 0.3, 0, -0.2] })
    const next = pulledRoof(shape, 1, 1, LOT24) as RoofShape
    expect(next.overhangs).toEqual([0.1, 0.2, 0.3, 0.4])
    expect(next.bulges).toEqual([0, 0.3, 0, -0.2])
    // The edges either side of it are held to half their chords, which only the neighbours' change: pulling
    // edge 0 in by 2.8 leaves its two neighbours 0.2 long, so their bulges come down to 0.1.
    const narrow = pulledRoof(shape, 0, -2.8, LOT24) as RoofShape
    expect(narrow.bulges).toEqual([0, 0.1, 0, -0.1])
  })

  it('is the roof itself for a pull of nothing', () => {
    expect(pulledRoof(roof(), 2, 0, LOT24)).toEqual(roof())
  })

  it.each([0, 1, 2, 3])('leaves a gable a rectangle when edge %i is pulled, turned however it is', (edge) => {
    const turn = (p: Vec2): Vec2 => {
      const angle = (30 * Math.PI) / 180
      return at(p.x * Math.cos(angle) - p.z * Math.sin(angle), p.x * Math.sin(angle) + p.z * Math.cos(angle))
    }
    const tilted = roof({ style: 'gable', nodes: [at(-2, -1.5), at(2, -1.5), at(2, 1.5), at(-2, 1.5)].map(turn) })
    expect(isStraightRectangle(tilted.nodes, tilted.bulges)).toBe(true)
    for (const distance of [1, -1, 0.35, -0.35]) {
      const next = pulledRoof(tilted, edge, distance, LOT24) as RoofShape
      expect(typeof next).toBe('object')
      expect(isStraightRectangle(next.nodes, next.bulges)).toBe(true)
      expect(closingError(next.nodes, next.style, next.bulges)).toBeNull()
    }
  })

  it('says why not: a side that cannot go further, and the edge of the lot', () => {
    expect(pulledRoof(roof(), 0, -3, LOT24)).toBe(PULL_STOPPED)
    expect(pulledRoof(roof({ nodes: [at(8, 0), at(12, 0), at(12, 3), at(8, 3)] }), 1, 0.5, LOT24)).toBe(OFF_LOT)
  })
})

describe('coneRadius and radiusPullRule', () => {
  it("reads a cone's radius, and nothing from a roof that is not one", () => {
    expect(coneRadius(cone(2))).toBeCloseTo(2, 9)
    expect(coneRadius(roof())).toBeNull()
  })

  it('lets the radius shrink as far as the least, and grow to the lot', () => {
    expect(radiusPullRule(cone(2), LOT24)).toEqual({ min: -1.5, max: LOT_DEFAULT, step: 0.05, fineStep: 0.01 })
    expect(radiusPullRule(cone(CONE_RADIUS_MIN), LOT24).min).toBe(0)
  })

  it('lets a cone that is smaller than the least grow, but not shrink', () => {
    expect(radiusPullRule(cone(0.4), LOT24).min).toBe(0)
  })
})

describe('grownCone', () => {
  it('moves every node out from the centre by the same factor, and every bulge with it', () => {
    const next = grownCone(cone(2), 0.5, LOT24) as RoofShape
    expect(next.nodes).toEqual([at(-2.5, 0), at(2.5, 0)])
    expect(next.bulges).toEqual([2.5, 2.5])
    const circle = circleOf(next.nodes, next.bulges)!
    expect(circle.radius).toBeCloseTo(2.5, 9)
    expect(circle.center.x).toBeCloseTo(0, 9)
    expect(circle.center.z).toBeCloseTo(0, 9)
  })

  it('grows about its own centre, wherever that is, and changes nothing else', () => {
    const shape = cone(2, at(3, -2))
    const next = grownCone(shape, 1, LOT24) as RoofShape
    expect(next.nodes).toEqual([at(0, -2), at(6, -2)])
    expect(next.bulges).toEqual([3, 3])
    expect({ ...next, nodes: [], bulges: [] }).toEqual({ ...shape, nodes: [], bulges: [] })
  })

  it('scales the bulges of a cone drawn the other way round, keeping their sign', () => {
    const next = grownCone(cone(2, at(0, 0), { bulges: [-2, -2] }), 0.5, LOT24) as RoofShape
    expect(next.nodes).toEqual([at(-2.5, 0), at(2.5, 0)])
    expect(next.bulges).toEqual([-2.5, -2.5])
    expect(circleOf(next.nodes, next.bulges)?.radius).toBeCloseTo(2.5, 9)
  })

  it('shrinks it, down to a radius of 0.5 m', () => {
    expect((grownCone(cone(2), -1.5, LOT24) as RoofShape).nodes).toEqual([at(-0.5, 0), at(0.5, 0)])
    expect((grownCone(cone(2), -1.5, LOT24) as RoofShape).bulges).toEqual([0.5, 0.5])
    expect(grownCone(cone(2), -1.55, LOT24)).toBe(CONE_SMALL_MESSAGE)
    expect(grownCone(cone(2), -3, LOT24)).toBe(CONE_SMALL_MESSAGE)
  })

  it('lets a cone under the least radius grow, and not shrink further', () => {
    expect(typeof grownCone(cone(0.4), 0.1, LOT24)).toBe('object')
    expect(grownCone(cone(0.4), -0.05, LOT24)).toBe(CONE_SMALL_MESSAGE)
  })

  it('stops when a node would leave the lot', () => {
    const near = cone(2, at(9, 0))
    expect(typeof grownCone(near, 1, LOT24)).toBe('object')
    expect(grownCone(near, 1.05, LOT24)).toBe(OFF_LOT)
  })

  it('gives the roof itself for a pull of nothing, and says what a roof that is no cone is', () => {
    const shape = cone(2)
    expect(grownCone(shape, 0, LOT24)).toBe(shape)
    expect(grownCone(roof(), 1, LOT24)).toBe(CONE_MESSAGE)
  })
})

describe('shiftedPitches', () => {
  it('moves both slopes by the same number of degrees', () => {
    const next = shiftedPitches(roof({ style: 'gable', pitchDeg: 30, pitchDegB: 40 }), 5)
    expect([next.pitchDeg, next.pitchDegB]).toEqual([35, 45])
    const flatter = shiftedPitches(roof({ style: 'gable', pitchDeg: 30, pitchDegB: 40 }), -15)
    expect([flatter.pitchDeg, flatter.pitchDegB]).toEqual([15, 25])
  })

  it('keeps fine steps clean, not 35.300000000000004', () => {
    const next = shiftedPitches(roof({ style: 'gable', pitchDeg: 35.2, pitchDegB: 40.1 }), 0.1)
    expect([next.pitchDeg, next.pitchDegB]).toEqual([35.3, 40.2])
  })
})
