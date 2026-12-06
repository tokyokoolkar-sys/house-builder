import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { RoofShape, Vec2 } from '../../core/types'
import { curveLength, curvePointAt } from '../walls'
import { baseOf, eaveLine, edgeBulgeUnder, moveNode, overhangFromReach, paramOnLine, pitchForHeight, ridgeHandle, snapOverhang } from './handles'
import { gableLift, reachFromOutline } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r', levelId: 'ground',
  nodes: [at(0, 0), at(4, 0), at(4, 3), at(0, 3)],
  bulges: [0, 0, 0, 0],
  style: 'flat',
  pitchDeg: 35,
  ridgeAlongFirstEdge: true,
  overhang: 0.3,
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
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)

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

describe('paramOnLine', () => {
  it('finds how far up a vertical line the ray passes', () => {
    const t = paramOnLine({ x: 0, y: 5, z: 10 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 })
    expect(t).toBeCloseTo(2, 9)
  })

  it('has no answer when the ray runs along the line', () => {
    const t = paramOnLine({ x: 1, y: 9, z: 0 }, { x: 0, y: -1, z: 0 }, { x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 })
    expect(t).toBeNull()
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

describe('ridge handle', () => {
  it('sits on the middle of a gable ridge', () => {
    const point = ridgeHandle(roof({ style: 'gable' }), WALL_HEIGHT)!
    expect(point.x).toBeCloseTo(2, 9)
    expect(point.z).toBeCloseTo(1.5, 9)
    expect(point.y).toBeCloseTo(WALL_HEIGHT + 1.5 * tan(35) + gableLift(35), 9)
  })

  it('sits on the apex of a cone, which rises from the base it is given', () => {
    // The cone's edge is the radius plus the overhang from the outer wall face: 2 + 0.3 + 0.075.
    const point = ridgeHandle(tower, WALL_HEIGHT - 0.5)!
    expect(point.x).toBeCloseTo(0, 9)
    expect(point.y).toBeCloseTo(WALL_HEIGHT - 0.5 + (2 + 0.3 + 0.075) * tan(35), 9)
  })

  it('is not there on a flat roof, or on a cone that is no longer round', () => {
    expect(ridgeHandle(roof(), WALL_HEIGHT)).toBeNull()
    expect(ridgeHandle({ ...tower, bulges: [2, 1] }, WALL_HEIGHT)).toBeNull()
  })

  it('turns a dragged height back into the pitch that puts the ridge there', () => {
    for (const style of ['gable', 'cone'] as const) {
      const shape = style === 'gable' ? roof({ style }) : tower
      const height = ridgeHandle({ ...shape, pitchDeg: 48 }, WALL_HEIGHT)!.y
      expect(pitchForHeight(shape, height, WALL_HEIGHT)).toBe(48)
    }
  })

  it('keeps the pitch within 15 and 60 degrees', () => {
    expect(pitchForHeight(tower, 0, WALL_HEIGHT)).toBe(15)
    expect(pitchForHeight(tower, 100, WALL_HEIGHT)).toBe(60)
  })
})

describe('eave handle', () => {
  // The handle sits at the eave's reach from the outline: the overhang plus half a wall to the outer face.
  const position = (shape: RoofShape) => {
    const { origin, direction } = eaveLine(shape, WALL_HEIGHT)!
    const t = reachFromOutline(shape.overhang)
    return {
      x: origin.x + direction.x * t,
      y: origin.y + direction.y * t,
      z: origin.z + direction.z * t,
    }
  }

  it('sits outside the middle of the first edge, whichever way the outline winds', () => {
    expect(position(roof()).z).toBeCloseTo(-(0.3 + 0.075), 9)
    const reversed = roof({ nodes: [at(4, 0), at(0, 0), at(0, 3), at(4, 3)] })
    expect(position(reversed).z).toBeCloseTo(-(0.3 + 0.075), 9)
    expect(position(reversed).x).toBeCloseTo(2, 9)
  })

  it('sits outside the arc of a curved first edge', () => {
    const point = position({ ...tower, overhang: 0.5 })
    expect(Math.hypot(point.x, point.z)).toBeCloseTo(2 + 0.5 + 0.075, 9)
    expect(point.y).toBeCloseTo(WALL_HEIGHT, 9)
  })

  it('rides down the slope of a gable eave', () => {
    const point = position(roof({ style: 'gable', overhang: 0.6 }))
    expect(point.y).toBeCloseTo(WALL_HEIGHT + gableLift(35) - (0.6 + 0.075) * tan(35), 9)
  })

  it('stays at ridge height when the first edge is a gable end', () => {
    const point = position(roof({ style: 'gable', ridgeAlongFirstEdge: false }))
    expect(point.y).toBeCloseTo(WALL_HEIGHT + 2 * tan(35) + gableLift(35), 9)
  })

  it('snaps the overhang to 0.05 m within 0 and 1', () => {
    expect(snapOverhang(0.62)).toBe(0.6)
    expect(snapOverhang(0.13)).toBe(0.15)
    expect(snapOverhang(-0.4)).toBe(0)
    expect(snapOverhang(2)).toBe(1)
  })

  it('reads a drag as an overhang from the outer wall face, so the face itself is 0', () => {
    // Dragged to the outer face, the handle is 0.075 out from the outline: an overhang of 0.
    expect(overhangFromReach(0.075)).toBe(0)
    expect(overhangFromReach(0.375)).toBe(0.3)
    expect(overhangFromReach(0.44)).toBe(0.35)
    expect(overhangFromReach(0.02)).toBe(0)
    expect(overhangFromReach(5)).toBe(1)
  })
})
