import { describe, expect, it } from 'vitest'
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
import { gableProfile } from './roofGeometry'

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
  it("sits on the outline at each edge's middle, at the roof's base, pointing out", () => {
    const arrows = [0, 1, 2, 3].map((i) => sideArrow(roof(), i, BASE)!)
    expect(arrows.map((a) => a.at)).toEqual([
      { x: 2, y: BASE, z: 0 },
      { x: 4, y: BASE, z: 1.5 },
      { x: 2, y: BASE, z: 3 },
      { x: 0, y: BASE, z: 1.5 },
    ])
    expect(arrows.map((a) => a.direction)).toEqual([
      { x: 0, y: 0, z: -1 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: -1, y: 0, z: 0 },
    ])
  })

  it('points out whichever way the outline is wound', () => {
    const turned = roof({ nodes: [at(0, 0), at(0, 3), at(4, 3), at(4, 0)] })
    expect(sideArrow(turned, 0, BASE)!.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(sideArrow(turned, 3, BASE)!.direction).toEqual({ x: 0, y: 0, z: -1 })
  })

  it("stays at the drawn line, whatever the edge's overhang is", () => {
    expect(sideArrow(roof({ overhangs: [1, 1, 1, 1] }), 0, BASE)!.at).toEqual({ x: 2, y: BASE, z: 0 })
  })

  it("sits on the middle of a curved edge's arc", () => {
    const arrow = sideArrow(roof({ bulges: [1, 0, 0, 0] }), 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(2, 6)
    expect(arrow.at.z).toBeCloseTo(-1, 6)
    expect(arrow.direction.z).toBeCloseTo(-1, 6)
  })

  it('is none for an edge with no length', () => {
    expect(sideArrow(roof({ nodes: [at(0, 0), at(0, 0), at(4, 3), at(0, 3)] }), 0, BASE)).toBeNull()
  })
})

describe('wedgeArrow', () => {
  it("sits a quarter of the way along a flat roof's edge from its first node, out by that edge's own reach, at the top of the slab, pointing out", () => {
    const shape = roof({ overhangs: [0.8, 0.3, 0.3, 0.3] })
    const wedge = wedgeArrow(shape, 0, BASE)!
    expect(wedge.at.x).toBeCloseTo(1, 9)
    expect(wedge.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(wedge.at.y).toBeCloseTo(BASE + 0.2, 9)
    expect(wedge.direction).toEqual({ x: 0, y: 0, z: -1 })
    // Edge 1 runs (4, 0) to (4, 3): a quarter along is z 0.75.
    const next = wedgeArrow(shape, 1, BASE)!
    expect(next.at.x).toBeCloseTo(4 + 0.3 + half, 9)
    expect(next.at.z).toBeCloseTo(0.75, 9)
  })

  it('counts from the edge\'s first node, so a reversed outline puts it at the other end of the same side', () => {
    const turned = roof({ nodes: [at(4, 0), at(0, 0), at(0, 3), at(4, 3)] })
    // Edge 0 now runs (4, 0) to (0, 0).
    expect(wedgeArrow(turned, 0, BASE)!.at.x).toBeCloseTo(3, 9)
  })

  it('points out whichever way the outline is wound', () => {
    const turned = roof({ nodes: [at(0, 0), at(0, 3), at(4, 3), at(4, 0)] })
    const wedge = wedgeArrow(turned, 0, BASE)!
    expect(wedge.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(wedge.at.x).toBeCloseTo(-(0.3 + half), 9)
    expect(wedge.at.z).toBeCloseTo(0.75, 9)
  })

  it("measures a flat roof's reach from what holds the edge up", () => {
    expect(wedgeArrow(roof(), 0, BASE, 0)!.at.z).toBeCloseTo(-0.3, 9)
    expect(wedgeArrow(roof(), 0, BASE, 0.4)!.at.z).toBeCloseTo(-0.7, 9)
  })

  it("sits on a curved edge's eave a quarter of its arc along, pointing out along the radius there", () => {
    // Edge 0 bows 1 m out over a 4 m chord: a circle of radius 2.5 centred at (2, 1.5).
    const wedge = wedgeArrow(roof({ bulges: [1, 0, 0, 0] }), 0, BASE)!
    const reach = 0.3 + half
    const angle = Math.atan2(-1.5, -2) + Math.atan(0.5)
    expect(wedge.at.x).toBeCloseTo(2 + (2.5 + reach) * Math.cos(angle), 6)
    expect(wedge.at.z).toBeCloseTo(1.5 + (2.5 + reach) * Math.sin(angle), 6)
    expect(wedge.direction.x).toBeCloseTo(Math.cos(angle), 6)
    expect(wedge.direction.z).toBeCloseTo(Math.sin(angle), 6)
  })

  it("puts a cone's wedge on the circle, a quarter of the way round edge 0, at the base", () => {
    const wedge = wedgeArrow(tower(), 0, BASE)!
    const reach = 2 + 0.3 + half
    expect(wedge.at.x).toBeCloseTo(-reach * Math.SQRT1_2, 6)
    expect(wedge.at.z).toBeCloseTo(-reach * Math.SQRT1_2, 6)
    expect(wedge.at.y).toBeCloseTo(BASE, 9)
    expect(wedge.direction.x).toBeCloseTo(-Math.SQRT1_2, 6)
    expect(wedge.direction.z).toBeCloseTo(-Math.SQRT1_2, 6)
  })

  it('points out of a cone drawn the other way round too', () => {
    // Negative bulges go round the other way: edge 0 now bows toward +z, and a quarter along it is at 135°.
    const wedge = wedgeArrow(tower({ bulges: [-2, -2] }), 0, BASE)!
    const reach = 2 + 0.3 + half
    expect(wedge.at.x).toBeCloseTo(-reach * Math.SQRT1_2, 6)
    expect(wedge.at.z).toBeCloseTo(reach * Math.SQRT1_2, 6)
    expect(wedge.direction.x).toBeCloseTo(-Math.SQRT1_2, 6)
    expect(wedge.direction.z).toBeCloseTo(Math.SQRT1_2, 6)
  })

  it("puts a gable's eave wedge on its slope's eave, which dips by that slope's pitch", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.3, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    // Edge 0 (z = 0) is slope A's eave: 1.5 + 0.875 from the middle, the ridge ridgeAcross from it.
    const a = wedgeArrow(shape, 0, BASE)!
    const run = 1.5 + 0.8 + half + ridgeAcross
    expect(a.at.x).toBeCloseTo(1, 9)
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
    // Edge 1 runs (4, 0) to (4, 3): a quarter along is z 0.75, across -0.75, over slope A.
    const endA = wedgeArrow(shape, 1, BASE)!
    expect(endA.at.x).toBeCloseTo(4 + 0.6 + half, 9)
    expect(endA.at.z).toBeCloseTo(0.75, 9)
    expect(endA.direction).toEqual({ x: 1, y: 0, z: 0 })
    // The same plane as slope A's eave wedge, which is at across -(1.5 + 0.8 + half).
    expect(endA.at.y).toBeCloseTo(eaveA.at.y + (-0.75 + (1.5 + 0.8 + half)) * Math.tan(rad(50)), 9)
    // Edge 3 runs (0, 3) to (0, 0): a quarter along is z 2.25, across 0.75, over slope B.
    const endB = wedgeArrow(shape, 3, BASE)!
    expect(endB.at.x).toBeCloseTo(-(0.4 + half), 9)
    expect(endB.at.z).toBeCloseTo(2.25, 9)
    expect(endB.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(endB.at.y).toBeCloseTo(eaveB.at.y + (1.5 + 0.3 + half - 0.75) * Math.tan(rad(35)), 9)
  })

  it('knows which edge is which from the frame, not the order of the points', () => {
    // Started at another corner: the ridge runs along z, and edge 0 (x = 4) is an eave.
    const turned = gable({ nodes: [at(4, 0), at(4, 3), at(0, 3), at(0, 0)], overhangs: [0.8, 0.3, 0.3, 0.3] })
    const wedge = wedgeArrow(turned, 0, BASE)!
    expect(wedge.at.x).toBeCloseTo(4 + 0.8 + half, 9)
    expect(wedge.at.z).toBeCloseTo(0.75, 9)
    expect(wedge.direction).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('is left out on an edge whose chord is shorter than 1 m, and kept at exactly 1 m', () => {
    const narrow = roof({ nodes: [at(0, 0), at(4, 0), at(4, 0.8), at(0, 0.8)] })
    expect(wedgeArrow(narrow, 1, BASE)).toBeNull()
    expect(wedgeArrow(narrow, 3, BASE)).toBeNull()
    expect(wedgeArrow(narrow, 0, BASE)).not.toBeNull()
    expect(wedgeArrow(roof({ nodes: [at(0, 0), at(4, 0), at(4, 1), at(0, 1)] }), 1, BASE)).not.toBeNull()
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
    expect(pitchShiftRange(gable({ pitchDeg: 30, pitchDegB: 40 }))).toEqual({ min: -15, max: 20 })
    expect(pitchShiftRange(gable({ pitchDeg: 40, pitchDegB: 30 }))).toEqual({ min: -15, max: 20 })
  })

  it('is nothing at all for slopes already at both ends, and always holds 0', () => {
    expect(pitchShiftRange(gable({ pitchDeg: ROOF_PITCH_MIN, pitchDegB: ROOF_PITCH_MAX }))).toEqual({ min: 0, max: 0 })
    expect(pitchShiftRange(gable({ pitchDeg: 70, pitchDegB: 10 }))).toEqual({ min: 0, max: 0 })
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
    // The wedge is at 225° round the circle (a quarter of the way along edge 0), so the arrow is at 45°.
    expect(arrow.at.x).toBeCloseTo(2 * Math.SQRT1_2, 6)
    expect(arrow.at.z).toBeCloseTo(2 * Math.SQRT1_2, 6)
    expect(arrow.at.y).toBe(BASE)
    expect(arrow.direction.x).toBeCloseTo(Math.SQRT1_2, 6)
    expect(arrow.direction.z).toBeCloseTo(Math.SQRT1_2, 6)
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
    // The wedge is at 135°, so the arrow is at 315°: toward +x and -z.
    expect(arrow.at.x).toBeCloseTo(2 * Math.SQRT1_2, 6)
    expect(arrow.at.z).toBeCloseTo(-2 * Math.SQRT1_2, 6)
    expect(arrow.direction.x).toBeCloseTo(Math.SQRT1_2, 6)
    expect(arrow.direction.z).toBeCloseTo(-Math.SQRT1_2, 6)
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
