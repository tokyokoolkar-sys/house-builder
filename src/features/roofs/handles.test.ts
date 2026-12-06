import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { RoofShape, Vec2 } from '../../core/types'
import { curveLength, curvePointAt } from '../walls'
import { baseOf, edgeBulgeUnder, moveNode, withConePitch, withOverhang, withSlopePitch } from './handles'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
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
  overhangs: [0.3, 0.3],
})

describe('edgeBulgeUnder', () => {
  const a = at(0, 0)
  const b = at(4, 0)

  it('takes the distance left of the edge, snapped to 0.25 m', () => {
    expect(edgeBulgeUnder(a, b, at(1, -0.9), [])).toBe(1)
    expect(edgeBulgeUnder(a, b, at(3, 0.6), [])).toBe(-0.5)
  })

  it('agrees with the side the walls bow to', () => {
    const bulge = edgeBulgeUnder(a, b, at(2, -1), [])
    const curve = { a, b, bulge }
    expect(curvePointAt(curve, curveLength(curve) / 2).z).toBeCloseTo(-1, 9)
  })

  it('is straight within 0.125 m of the chord', () => {
    expect(edgeBulgeUnder(a, b, at(2, 0.125), [])).toBe(0)
  })

  it('stops at a half circle', () => {
    expect(edgeBulgeUnder(a, b, at(2, -9), [])).toBe(2)
  })

  it('snaps exactly to the bulge of a wall joining the same two points', () => {
    const wall = { a: at(0.005, 0), b: at(4, 0), bulge: 0.8284 }
    expect(edgeBulgeUnder(a, b, at(2, -1.1), [wall])).toBe(0.8284)
  })

  it('flips the sign of a wall drawn the other way round', () => {
    expect(edgeBulgeUnder(a, b, at(2, -1), [{ a: b, b: a, bulge: -1.1 }])).toBe(1.1)
  })

  it('ignores a wall more than 0.3 m of bulge away, or one with other ends', () => {
    expect(edgeBulgeUnder(a, b, at(2, -0.5), [{ a, b, bulge: 1 }])).toBe(0.5)
    expect(edgeBulgeUnder(a, b, at(2, -1), [{ a, b: at(4, 0.02), bulge: 1.1 }])).toBe(1)
  })

  it('picks the nearer of two walls on the same ends, as in a round tower', () => {
    const halves = [
      { a, b, bulge: 2 },
      { a: b, b: a, bulge: 2 },
    ]
    expect(edgeBulgeUnder(a, b, at(2, 1.9), halves)).toBe(-2)
  })
})

describe('moveNode', () => {
  it('moves one node and keeps the bulges', () => {
    const moved = moveNode(roof({ bulges: [1, 0, 0, 0] }), 2, at(5, 3))
    expect(moved.nodes[2]).toEqual(at(5, 3))
    expect(moved.bulges).toEqual([1, 0, 0, 0])
  })

  it('clamps the bulges of edges that got shorter to half their chord', () => {
    const moved = moveNode(roof({ bulges: [2, 0, 0, -1.5] }), 0, at(3, 0))
    expect(moved.bulges[0]).toBeCloseTo(0.5, 9)
    expect(moved.bulges[3]).toBeCloseTo(-1.5, 9)
  })

  it('leaves the edges that do not touch the node alone', () => {
    // A bulge taken from a wall can pass the half circle of its edge by a few millimetres.
    const moved = moveNode(roof({ bulges: [2.004, 0, 0, 0] }), 2, at(5, 3))
    expect(moved.bulges[0]).toBe(2.004)
  })
})

describe('base of a roof', () => {
  it("is its level's top plus the base offset", () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'upper', height: 2.7 })
    // The ground is 3 m tall and its slab 0.2 m, so level 1 starts at 3.2 m and its top is 5.9 m: a roof there sits on that top.
    expect(baseOf(roof({ levelId: 'upper', baseOffset: 0.5 }), doc)).toBeCloseTo(WALL_HEIGHT + 0.2 + 2.7 + 0.5, 9)
    expect(baseOf(roof({ style: 'gable', baseOffset: 0.5 }), doc)).toBeCloseTo(WALL_HEIGHT + 0.5, 9)
  })

  it('is the wall top for a flat roof under a level above too: thickness never sinks it', () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'upper', height: 2.7 })
    expect(baseOf(roof({ baseOffset: 0.5, slabThickness: 0.5 }), doc)).toBeCloseTo(WALL_HEIGHT + 0.5, 9)
    expect(baseOf(roof({ levelId: 'upper' }), doc)).toBeCloseTo(WALL_HEIGHT + 0.2 + 2.7, 9)
  })
})

describe('withOverhang', () => {
  it("changes one edge's overhang and no other", () => {
    expect(withOverhang(roof(), 2, 0.7).overhangs).toEqual([0.3, 0.3, 0.7, 0.3])
    expect(withOverhang(roof({ style: 'gable' }), 0, 0).overhangs).toEqual([0, 0.3, 0.3, 0.3])
  })

  it('gives every edge of a cone the same overhang, as the cone has one', () => {
    expect(withOverhang(tower, 1, 0.6).overhangs).toEqual([0.6, 0.6])
  })
})

describe('withSlopePitch', () => {
  it('changes slope A or slope B and leaves the other', () => {
    const gable = roof({ style: 'gable' })
    expect(withSlopePitch(gable, 0, 50)).toMatchObject({ pitchDeg: 50, pitchDegB: 35 })
    expect(withSlopePitch(gable, 1, 20)).toMatchObject({ pitchDeg: 35, pitchDegB: 20 })
  })

  it("takes a cone's one pitch for both, so a restyle to gable starts level", () => {
    expect(withConePitch(tower, 45)).toMatchObject({ pitchDeg: 45, pitchDegB: 45 })
  })
})
