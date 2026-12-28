import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { ROOF_PITCH_MAX, ROOF_PITCH_MIN, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { RoofShape, Vec2 } from '../../core/types'
import {
  apexArrow,
  baseArrow,
  pitchShiftAfterDrag,
  pitchShiftRange,
  radiusArrow,
  ridgeArrow,
  sideArrow,
  thicknessArrow,
  wedgeArrow,
} from './arrows'
import { gableProfile, roofGeometry } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const half = WALL_THICKNESS / 2
const BASE = WALL_HEIGHT
const rad = (deg: number) => (deg * Math.PI) / 180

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
  slopes: DEFAULT_FINISH.slopes(true),
  ends: DEFAULT_FINISH.ends(true),
  ...patch,
})
const tower = (patch: Partial<RoofShape> = {}) =>
  roof({ nodes: [at(-2, 0), at(2, 0)], bulges: [2, 2], style: 'cone', overhangs: [0.3, 0.3], ...patch })
const gable = (patch: Partial<RoofShape> = {}) => roof({ style: 'gable', ...patch })

describe('sideArrow', () => {
  // Where the v7 overhang arrow stood: on the eave line, outside the roof, so it is not hidden under the surface.
  it("sits on a flat roof's eave line at the edge's middle, out by that edge's own reach, at the top of the slab, pointing out", () => {
    const shape = roof({ overhangs: [0.8, 0.3, 0.3, 0.3] })
    const arrow = sideArrow(shape, 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(2, 9)
    expect(arrow.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(arrow.at.y).toBeCloseTo(BASE + 0.2, 9)
    expect(arrow.direction).toEqual({ x: 0, y: 0, z: -1 })
    expect(sideArrow(shape, 1, BASE)!.at.x).toBeCloseTo(4 + 0.3 + half, 9)
  })

  it('stands outside the drawn edge by the overhang and the wall, never on it', () => {
    const arrows = [0, 1, 2, 3].map((i) => sideArrow(roof(), i, BASE)!)
    expect(arrows.map((a) => a.at)).toEqual([
      expect.objectContaining({ x: 2, z: -(0.3 + half) }),
      expect.objectContaining({ x: 4 + 0.3 + half, z: 1.5 }),
      expect.objectContaining({ x: 2, z: 3 + 0.3 + half }),
      expect.objectContaining({ x: -(0.3 + half), z: 1.5 }),
    ])
    expect(arrows.map((a) => a.direction)).toEqual([
      { x: 0, y: 0, z: -1 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: -1, y: 0, z: 0 },
    ])
  })

  it('grows out with the overhang, so a pull never lets the arrow sink back under the roof', () => {
    expect(sideArrow(roof({ overhangs: [1, 1, 1, 1] }), 0, BASE)!.at.z).toBeCloseTo(-(1 + half), 9)
    expect(sideArrow(roof({ overhangs: [0, 0, 0, 0] }), 0, BASE)!.at.z).toBeCloseTo(-half, 9)
  })

  it("measures a flat roof's reach from what holds the edge up", () => {
    expect(sideArrow(roof(), 0, BASE, 0)!.at.z).toBeCloseTo(-0.3, 9)
    expect(sideArrow(roof(), 0, BASE, 0.4)!.at.z).toBeCloseTo(-0.7, 9)
  })

  it('points out whichever way the outline is wound', () => {
    const turned = roof({ nodes: [at(0, 0), at(0, 3), at(4, 3), at(4, 0)] })
    const arrow = sideArrow(turned, 0, BASE)!
    expect(arrow.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(arrow.at.x).toBeCloseTo(-(0.3 + half), 9)
    expect(sideArrow(turned, 3, BASE)!.direction).toEqual({ x: 0, y: 0, z: -1 })
  })

  it("sits on the middle of a curved edge's arc, pushed out", () => {
    const arrow = sideArrow(roof({ bulges: [1, 0, 0, 0] }), 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(2, 6)
    expect(arrow.at.z).toBeCloseTo(-1 - (0.3 + half), 6)
    expect(arrow.direction.z).toBeCloseTo(-1, 6)
  })

  it("puts a cone's arrow on the circle pushed out, at the base", () => {
    const arrow = sideArrow(tower(), 0, BASE)!
    expect(arrow.at.z).toBeCloseTo(-(2 + 0.3 + half), 6)
    expect(arrow.at.y).toBeCloseTo(BASE, 9)
  })

  it("puts a gable's eave arrow on its slope's eave, which dips by that slope's pitch", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.3, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    // Edge 0 (z = 0) is slope A's eave: 1.5 + 0.875 from the middle, the ridge ridgeAcross from it.
    const a = sideArrow(shape, 0, BASE)!
    const run = 1.5 + 0.8 + half + ridgeAcross
    expect(a.at.x).toBeCloseTo(2, 9)
    expect(a.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(a.at.y).toBeCloseTo(BASE + ridgeHeight - run * Math.tan(rad(50)), 9)
    const b = sideArrow(shape, 2, BASE)!
    expect(b.at.y).toBeCloseTo(BASE + ridgeHeight - (1.5 + 0.3 + half - ridgeAcross) * Math.tan(rad(35)), 9)
  })

  it("puts a gable's end arrow at the outer middle of the rake: the ridge's end, at the ridge's height", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.3, 0.6, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    const arrow = sideArrow(shape, 1, BASE)!
    expect(arrow.at.x).toBeCloseTo(4 + 0.6 + half, 9)
    expect(arrow.at.z).toBeCloseTo(1.5 + ridgeAcross, 9)
    expect(arrow.at.y).toBeCloseTo(BASE + ridgeHeight, 9)
    expect(arrow.direction).toEqual({ x: 1, y: 0, z: 0 })
    // And the other end, edge 3 (x = 0), is out the other way.
    const other = sideArrow(shape, 3, BASE)!
    expect(other.at.x).toBeCloseTo(-(0.3 + half), 9)
    expect(other.direction).toEqual({ x: -1, y: 0, z: 0 })
  })

  it('knows which edge is which from the frame, not the order of the points', () => {
    // Started at another corner: the ridge runs along z, and edge 0 (x = 4) is an eave.
    const turned = gable({ nodes: [at(4, 0), at(4, 3), at(0, 3), at(0, 0)], overhangs: [0.8, 0.3, 0.3, 0.3] })
    const arrow = sideArrow(turned, 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(4 + 0.8 + half, 9)
    expect(arrow.at.z).toBeCloseTo(1.5, 9)
    expect(arrow.direction).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('is none for an edge with no length', () => {
    expect(sideArrow(roof({ nodes: [at(0, 0), at(0, 0), at(4, 3), at(0, 3)] }), 0, BASE)).toBeNull()
  })
})

describe('the side arrow against the roof it belongs to', () => {
  /** The mesh's vertices (Float32, so compare to 1e-4 m), as plain points. */
  const verticesOf = (geometry: BufferGeometry) => {
    const position = geometry.getAttribute('position')
    return Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) }))
  }
  const most = (values: number[], pick: 'min' | 'max') => Math[pick](...values)

  it("stands at a flat roof's outer edge on top of the slab, where the surface ends", () => {
    const shape = roof({ overhangs: [0.8, 0.5, 0.3, 0.3], slabThickness: 0.3 })
    const points = verticesOf(roofGeometry(shape, BASE))
    const side = [0, 1, 2, 3].map((i) => sideArrow(shape, i, BASE, half)!)
    expect(side[0].at.z).toBeCloseTo(most(points.map((p) => p.z), 'min'), 4)
    expect(side[1].at.x).toBeCloseTo(most(points.map((p) => p.x), 'max'), 4)
    expect(side[2].at.z).toBeCloseTo(most(points.map((p) => p.z), 'max'), 4)
    expect(side[3].at.x).toBeCloseTo(most(points.map((p) => p.x), 'min'), 4)
    for (const arrow of side) expect(arrow.at.y).toBeCloseTo(most(points.map((p) => p.y), 'max'), 4)
  })

  it("stands on a gable's eave, at the height of the slope's top edge there, not under it", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.5, 0.3, 0.3] })
    const points = verticesOf(roofGeometry(shape, BASE))
    for (const edge of [0, 2]) {
      const arrow = sideArrow(shape, edge, BASE)!
      // The slope's top edge is the highest vertex out where the eave ends.
      const eave = points.filter((p) => Math.abs(p.z - arrow.at.z) < 1e-4)
      expect(eave.length).toBeGreaterThan(0)
      expect(arrow.at.y).toBeCloseTo(most(eave.map((p) => p.y), 'max'), 4)
    }
  })

  it("stands at a gable's ridge end past the end wall, at the ridge's height", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.3, 0.6, 0.3, 0.4] })
    const points = verticesOf(roofGeometry(shape, BASE))
    const arrow = sideArrow(shape, 1, BASE)!
    expect(arrow.at.x).toBeCloseTo(most(points.map((p) => p.x), 'max'), 4)
    expect(arrow.at.y).toBeCloseTo(most(points.map((p) => p.y), 'max'), 4)
  })
})

describe('the side arrow and the wedge of one edge', () => {
  const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

  /** how far outside each drawn edge of the 4 by 3 roof() a point is */
  const outside = [
    (p: { x: number; z: number }) => -p.z,
    (p: { x: number; z: number }) => p.x - 4,
    (p: { x: number; z: number }) => p.z - 3,
    (p: { x: number; z: number }) => -p.x,
  ]
  const chords = [4, 3, 4, 3]

  it("share a flat roof's eave line, 35% of the edge apart", () => {
    const shape = roof({ overhangs: [0.8, 0.5, 0.3, 0.3] })
    for (const edge of [0, 1, 2, 3]) {
      const side = sideArrow(shape, edge, BASE)!
      const wedge = wedgeArrow(shape, edge, BASE)!
      expect(side.direction).toEqual(wedge.direction)
      expect(side.at.y).toBeCloseTo(wedge.at.y, 9)
      // The same distance out from the drawn edge: one eave line.
      expect(outside[edge](side.at)).toBeCloseTo(outside[edge](wedge.at), 9)
      // The middle less the wedge's 15%.
      expect(apart(side.at, wedge.at)).toBeCloseTo(chords[edge] * 0.35, 9)
    }
  })

  it("share a curved edge's eave arc, 35% of the arc apart, as far from its centre as each other", () => {
    // Edge 0 bows 1 m out over a 4 m chord: a circle of radius 2.5 about (2, 1.5).
    const shape = roof({ bulges: [1, 0, 0, 0] })
    const side = sideArrow(shape, 0, BASE)!
    const wedge = wedgeArrow(shape, 0, BASE)!
    const reach = 2.5 + 0.3 + half
    expect(Math.hypot(side.at.x - 2, side.at.z - 1.5)).toBeCloseTo(reach, 6)
    expect(Math.hypot(wedge.at.x - 2, wedge.at.z - 1.5)).toBeCloseTo(reach, 6)
    // 15% of the arc is under a third of the angle of the middle's, so they are well apart.
    expect(apart(side.at, wedge.at)).toBeGreaterThan(1)
  })

  it("share a gable eave's height, since an eave is level", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.3, 0.3, 0.3] })
    for (const edge of [0, 2]) {
      expect(sideArrow(shape, edge, BASE)!.at.y).toBeCloseTo(wedgeArrow(shape, edge, BASE)!.at.y, 9)
    }
  })

  it("part on a gable's end: the side arrow at the ridge's end, the wedge down the rake at 15%", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.6, 0.3, 0.4] })
    const { ridgeAcross } = gableProfile(1.5, 50, 35)
    const side = sideArrow(shape, 1, BASE)!
    const wedge = wedgeArrow(shape, 1, BASE)!
    // Both stand out past the end by its reach; the arrow is at the ridge's end, the wedge 15% along the end.
    expect(side.at.x).toBeCloseTo(wedge.at.x, 9)
    expect(side.at.z).toBeCloseTo(1.5 + ridgeAcross, 9)
    expect(wedge.at.z).toBeCloseTo(0.45, 9)
    // The wedge is as far below the ridge's end as the rake falls over the stretch between them (slope A, 50°).
    expect(side.at.y - wedge.at.y).toBeCloseTo(Math.abs(0.45 - (1.5 + ridgeAcross)) * Math.tan(rad(50)), 9)
    expect(apart(side.at, wedge.at)).toBeGreaterThan(0.3)
  })
})

describe('wedgeArrow', () => {
  it("sits 15% of the way along a flat roof's edge from its first node, out by that edge's own reach, at the top of the slab, pointing out", () => {
    const shape = roof({ overhangs: [0.8, 0.3, 0.3, 0.3] })
    const wedge = wedgeArrow(shape, 0, BASE)!
    expect(wedge.at.x).toBeCloseTo(0.6, 9)
    expect(wedge.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(wedge.at.y).toBeCloseTo(BASE + 0.2, 9)
    expect(wedge.direction).toEqual({ x: 0, y: 0, z: -1 })
    // Edge 1 runs (4, 0) to (4, 3): 15% along is z 0.45.
    const next = wedgeArrow(shape, 1, BASE)!
    expect(next.at.x).toBeCloseTo(4 + 0.3 + half, 9)
    expect(next.at.z).toBeCloseTo(0.45, 9)
  })

  it('counts from the edge\'s first node, so a reversed outline puts it at the other end of the same side', () => {
    const turned = roof({ nodes: [at(4, 0), at(0, 0), at(0, 3), at(4, 3)] })
    // Edge 0 now runs (4, 0) to (0, 0).
    expect(wedgeArrow(turned, 0, BASE)!.at.x).toBeCloseTo(3.4, 9)
  })

  it('points out whichever way the outline is wound', () => {
    const turned = roof({ nodes: [at(0, 0), at(0, 3), at(4, 3), at(4, 0)] })
    const wedge = wedgeArrow(turned, 0, BASE)!
    expect(wedge.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(wedge.at.x).toBeCloseTo(-(0.3 + half), 9)
    expect(wedge.at.z).toBeCloseTo(0.45, 9)
  })

  it("measures a flat roof's reach from what holds the edge up", () => {
    expect(wedgeArrow(roof(), 0, BASE, 0)!.at.z).toBeCloseTo(-0.3, 9)
    expect(wedgeArrow(roof(), 0, BASE, 0.4)!.at.z).toBeCloseTo(-0.7, 9)
  })

  it("sits on a curved edge's eave 15% of its arc along, pointing out along the radius there", () => {
    // Edge 0 bows 1 m out over a 4 m chord: a circle of radius 2.5 centred at (2, 1.5), the arc sweeping 4 atan(0.5).
    const wedge = wedgeArrow(roof({ bulges: [1, 0, 0, 0] }), 0, BASE)!
    const reach = 0.3 + half
    const angle = Math.atan2(-1.5, -2) + 0.15 * 4 * Math.atan(0.5)
    expect(wedge.at.x).toBeCloseTo(2 + (2.5 + reach) * Math.cos(angle), 6)
    expect(wedge.at.z).toBeCloseTo(1.5 + (2.5 + reach) * Math.sin(angle), 6)
    expect(wedge.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(wedge.direction.z).toBeCloseTo(Math.sin(angle), 6)
  })

  it("puts a cone's wedge on the circle, 15% of the way round edge 0, at the base", () => {
    const wedge = wedgeArrow(tower(), 0, BASE)!
    const reach = 2 + 0.3 + half
    // Edge 0 is the half circle from 180° on: 15% of it is 27° further, at 207°.
    const angle = rad(207)
    expect(wedge.at.x).toBeCloseTo(reach * Math.cos(angle), 6)
    expect(wedge.at.z).toBeCloseTo(reach * Math.sin(angle), 6)
    expect(wedge.at.y).toBeCloseTo(BASE, 9)
    expect(wedge.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(wedge.direction.z).toBeCloseTo(Math.sin(angle), 6)
  })

  it('points out of a cone drawn the other way round too', () => {
    // Negative bulges go round the other way: edge 0 now bows toward +z, and 15% along it is at 153°.
    const wedge = wedgeArrow(tower({ bulges: [-2, -2] }), 0, BASE)!
    const reach = 2 + 0.3 + half
    const angle = rad(153)
    expect(wedge.at.x).toBeCloseTo(reach * Math.cos(angle), 6)
    expect(wedge.at.z).toBeCloseTo(reach * Math.sin(angle), 6)
    expect(wedge.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(wedge.direction.z).toBeCloseTo(Math.sin(angle), 6)
  })

  it("puts a gable's eave wedge on its slope's eave, which dips by that slope's pitch", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.3, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    // Edge 0 (z = 0) is slope A's eave: 1.5 + 0.875 from the middle, the ridge ridgeAcross from it.
    const a = wedgeArrow(shape, 0, BASE)!
    const run = 1.5 + 0.8 + half + ridgeAcross
    expect(a.at.x).toBeCloseTo(0.6, 9)
    expect(a.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(a.at.y).toBeCloseTo(BASE + ridgeHeight - run * Math.tan(rad(50)), 9)
    const b = wedgeArrow(shape, 2, BASE)!
    expect(b.at.y).toBeCloseTo(BASE + ridgeHeight - (1.5 + 0.3 + half - ridgeAcross) * Math.tan(rad(35)), 9)
  })

  it("puts a gable's end wedge on the end's slanting top edge, at its height there on the slope it is over", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.6, 0.3, 0.4] })
    // Slope A is the -z side here (across = z - 1.5), slope B the +z side; the ridge has slid toward A.
    const eaveA = wedgeArrow(shape, 0, BASE)!
    const eaveB = wedgeArrow(shape, 2, BASE)!
    // Edge 1 runs (4, 0) to (4, 3): 15% along is z 0.45, across -1.05, over slope A.
    const endA = wedgeArrow(shape, 1, BASE)!
    expect(endA.at.x).toBeCloseTo(4 + 0.6 + half, 9)
    expect(endA.at.z).toBeCloseTo(0.45, 9)
    expect(endA.direction).toEqual({ x: 1, y: 0, z: 0 })
    // The same plane as slope A's eave wedge, which is at across -(1.5 + 0.8 + half).
    expect(endA.at.y).toBeCloseTo(eaveA.at.y + (-1.05 + (1.5 + 0.8 + half)) * Math.tan(rad(50)), 9)
    // Edge 3 runs (0, 3) to (0, 0): 15% along is z 2.55, across 1.05, over slope B.
    const endB = wedgeArrow(shape, 3, BASE)!
    expect(endB.at.x).toBeCloseTo(-(0.4 + half), 9)
    expect(endB.at.z).toBeCloseTo(2.55, 9)
    expect(endB.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(endB.at.y).toBeCloseTo(eaveB.at.y + (1.5 + 0.3 + half - 1.05) * Math.tan(rad(35)), 9)
  })

  it('knows which edge is which from the frame, not the order of the points', () => {
    // Started at another corner: the ridge runs along z, and edge 0 (x = 4) is an eave.
    const turned = gable({ nodes: [at(4, 0), at(4, 3), at(0, 3), at(0, 0)], overhangs: [0.8, 0.3, 0.3, 0.3] })
    const wedge = wedgeArrow(turned, 0, BASE)!
    expect(wedge.at.x).toBeCloseTo(4 + 0.8 + half, 9)
    expect(wedge.at.z).toBeCloseTo(0.45, 9)
    expect(wedge.direction).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('is left out on an edge whose chord is shorter than 1.5 m, and kept at exactly 1.5 m', () => {
    const narrow = roof({ nodes: [at(0, 0), at(4, 0), at(4, 0.8), at(0, 0.8)] })
    expect(wedgeArrow(narrow, 1, BASE)).toBeNull()
    expect(wedgeArrow(narrow, 3, BASE)).toBeNull()
    expect(wedgeArrow(narrow, 0, BASE)).not.toBeNull()
    expect(wedgeArrow(roof({ nodes: [at(0, 0), at(4, 0), at(4, 1.45), at(0, 1.45)] }), 1, BASE)).toBeNull()
    expect(wedgeArrow(roof({ nodes: [at(0, 0), at(4, 0), at(4, 1.5), at(0, 1.5)] }), 1, BASE)).not.toBeNull()
  })

  it('is left out on an edge with no length', () => {
    expect(wedgeArrow(roof({ nodes: [at(0, 0), at(0, 0), at(4, 3), at(0, 3)] }), 0, BASE)).toBeNull()
  })
})

describe('ridgeArrow', () => {
  it("sits over a gable's ridge, in the middle of it, at its height, pointing up", () => {
    const { ridgeHeight } = gableProfile(1.5, 35, 35)
    expect(ridgeArrow(gable(), BASE)).toEqual({ at: { x: 2, y: BASE + ridgeHeight, z: 1.5 }, direction: { x: 0, y: 1, z: 0 } })
  })

  it('follows the ridge as it slides toward the steeper slope', () => {
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    const arrow = ridgeArrow(gable({ pitchDeg: 50, pitchDegB: 35 }), BASE)!
    expect(ridgeAcross).toBeLessThan(0)
    expect(arrow.at.z).toBeCloseTo(1.5 + ridgeAcross, 9)
    expect(arrow.at.y).toBeCloseTo(BASE + ridgeHeight, 9)
  })

  it('goes along the ridge when it runs the other way', () => {
    const arrow = ridgeArrow(gable({ ridgeAlongFirstEdge: false }), BASE)!
    // The ridge now runs along z, across is x, and halfAcross is 2.
    const { ridgeHeight } = gableProfile(2, 35, 35)
    expect(arrow.at.x).toBeCloseTo(2, 9)
    expect(arrow.at.z).toBeCloseTo(1.5, 9)
    expect(arrow.at.y).toBeCloseTo(BASE + ridgeHeight, 9)
  })

  it('is none for a flat roof or a cone', () => {
    expect(ridgeArrow(roof(), BASE)).toBeNull()
    expect(ridgeArrow(tower(), BASE)).toBeNull()
  })
})

describe('pitchShiftRange', () => {
  it('lets both slopes move together until the first of them reaches the range', () => {
    expect(pitchShiftRange(gable({ pitchDeg: 30, pitchDegB: 40 }))).toEqual({ min: ROOF_PITCH_MIN - 30, max: 20 })
    expect(pitchShiftRange(gable({ pitchDeg: 40, pitchDegB: 30 }))).toEqual({ min: ROOF_PITCH_MIN - 30, max: 20 })
  })

  it('is nothing at all for slopes already at both ends, and always holds 0', () => {
    expect(pitchShiftRange(gable({ pitchDeg: ROOF_PITCH_MIN, pitchDegB: ROOF_PITCH_MAX }))).toEqual({ min: 0, max: 0 })
    expect(pitchShiftRange(gable({ pitchDeg: 70, pitchDegB: ROOF_PITCH_MIN - 1 }))).toEqual({ min: 0, max: 0 })
  })
})

describe('pitchShiftAfterDrag', () => {
  const ridge = (a: number, b: number) => gableProfile(1.5, a, b).ridgeHeight

  it('stays put when not dragged, rises when pulled up, falls when pushed down', () => {
    expect(pitchShiftAfterDrag(gable(), 0)).toBeCloseTo(0, 9)
    expect(pitchShiftAfterDrag(gable(), 0.3)).toBeGreaterThan(0)
    expect(pitchShiftAfterDrag(gable(), -0.3)).toBeLessThan(0)
  })

  it.each([
    [35, 35, 0.4],
    [30, 40, 0.25],
    [30, 40, -0.3],
    [50, 20, 0.15],
  ])("makes the ridge follow the pointer: slopes %i/%i, a pull of %f m lifts it by that much", (a, b, rise) => {
    const shift = pitchShiftAfterDrag(gable({ pitchDeg: a, pitchDegB: b }), rise)
    expect(ridge(a + shift, b + shift) - ridge(a, b)).toBeCloseTo(rise, 6)
  })

  it('stops where the first slope reaches the range', () => {
    const shape = gable({ pitchDeg: 30, pitchDegB: 40 })
    expect(pitchShiftAfterDrag(shape, 50)).toBe(ROOF_PITCH_MAX - 40)
    expect(pitchShiftAfterDrag(shape, -50)).toBe(ROOF_PITCH_MIN - 30)
  })
})

describe('apexArrow', () => {
  it("sits at a cone's apex pointing up, with the cone's run", () => {
    const arrow = apexArrow(tower({ pitchDeg: 45 }), BASE)!
    expect(arrow.at.x).toBeCloseTo(0, 6)
    expect(arrow.at.y).toBeCloseTo(BASE + 2 + 0.3 + half, 6)
    expect(arrow.direction).toEqual({ x: 0, y: 1, z: 0 })
    expect(arrow.run).toBeCloseTo(2 + 0.3 + half, 6)
  })

  it('is none for a roof that is not a cone', () => {
    expect(apexArrow(roof(), BASE)).toBeNull()
  })
})

describe('radiusArrow', () => {
  it("sits on the cone's drawn circle straight across from its wedge, at the base, pointing out", () => {
    const arrow = radiusArrow(tower(), BASE)!
    // The wedge is at 207° round the circle (15% of the way along edge 0), so the arrow is at 27°.
    const angle = rad(27)
    expect(arrow.at.x).toBeCloseTo(2 * Math.cos(angle), 6)
    expect(arrow.at.z).toBeCloseTo(2 * Math.sin(angle), 6)
    expect(arrow.at.y).toBe(BASE)
    expect(arrow.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(arrow.direction.z).toBeCloseTo(Math.sin(angle), 6)
    expect(arrow.direction.y).toBe(0)
  })

  it("keeps clear of the wedge, whatever the cone's size or place", () => {
    const wide = tower({ nodes: [at(1, 5), at(9, 5)], bulges: [4, 4] })
    const wedge = wedgeArrow(wide, 0, BASE)!
    const arrow = radiusArrow(wide, BASE)!
    // Across a circle of radius 4 centred at (5, 5): the two are 8 m apart, less the wedge's reach.
    expect(Math.hypot(arrow.at.x - 5, arrow.at.z - 5)).toBeCloseTo(4, 6)
    expect(Math.hypot(wedge.at.x - arrow.at.x, wedge.at.z - arrow.at.z)).toBeGreaterThan(7.5)
  })

  it('is none for a roof that is not a cone', () => {
    expect(radiusArrow(roof(), BASE)).toBeNull()
    expect(radiusArrow(gable(), BASE)).toBeNull()
  })

  it('stands across from the wedge on a cone drawn the other way round too', () => {
    const arrow = radiusArrow(tower({ bulges: [-2, -2] }), BASE)!
    // The wedge is at 153°, so the arrow is at 333°: toward +x and -z.
    const angle = rad(333)
    expect(arrow.at.x).toBeCloseTo(2 * Math.cos(angle), 6)
    expect(arrow.at.z).toBeCloseTo(2 * Math.sin(angle), 6)
    expect(arrow.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(arrow.direction.z).toBeCloseTo(Math.sin(angle), 6)
  })
})

describe("baseArrow and thicknessArrow", () => {
  it("puts the base arrow under the roof's middle at its base, pointing down", () => {
    const arrow = baseArrow(roof({ baseOffset: 0.4 }), BASE + 0.4)
    expect(arrow.at).toEqual({ x: 2, y: BASE + 0.4, z: 1.5 })
    expect(arrow.direction).toEqual({ x: 0, y: -1, z: 0 })
  })

  it("centres a cone's base arrow on its circle", () => {
    expect(baseArrow(tower(), BASE).at).toMatchObject({ x: 0, z: 0 })
  })

  it("puts the thickness arrow on top of a flat slab, pointing up; no other style has one", () => {
    const arrow = thicknessArrow(roof({ slabThickness: 0.3 }), BASE)!
    expect(arrow.at).toEqual({ x: 2, y: BASE + 0.3, z: 1.5 })
    expect(arrow.direction).toEqual({ x: 0, y: 1, z: 0 })
    expect(thicknessArrow(gable(), BASE)).toBeNull()
    expect(thicknessArrow(tower(), BASE)).toBeNull()
  })
})
