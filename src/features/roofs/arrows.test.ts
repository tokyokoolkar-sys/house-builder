import { describe, expect, it } from 'vitest'
import { ROOF_PITCH_MAX, ROOF_PITCH_MIN, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { RoofShape, Vec2 } from '../../core/types'
import {
  apexArrow,
  baseArrow,
  gablePitchArrow,
  overhangArrow,
  overhangArrowCount,
  pitchAfterDrag,
  thicknessArrow,
} from './arrows'
import { gableProfile } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const half = WALL_THICKNESS / 2
const BASE = WALL_HEIGHT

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

describe("overhangArrow", () => {
  it("sits on a flat roof's edge middle, out by that edge's own reach, at the top of the slab, pointing out", () => {
    const arrow = overhangArrow(roof({ overhangs: [0.8, 0.3, 0.3, 0.3] }), 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(2, 9)
    expect(arrow.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(arrow.at.y).toBeCloseTo(BASE + 0.2, 9)
    expect(arrow.direction).toEqual({ x: 0, y: 0, z: -1 })
    expect(overhangArrow(roof({ overhangs: [0.8, 0.3, 0.3, 0.3] }), 1, BASE)!.at.x).toBeCloseTo(4 + 0.3 + half, 9)
  })

  it("points out whichever way the outline is wound", () => {
    const turned = roof({ nodes: [at(0, 0), at(0, 3), at(4, 3), at(4, 0)] })
    const arrow = overhangArrow(turned, 0, BASE)!
    expect(arrow.direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(arrow.at.x).toBeCloseTo(-(0.3 + half), 9)
  })

  it("sits on the middle of a curved edge's arc, pushed out", () => {
    const arrow = overhangArrow(roof({ bulges: [1, 0, 0, 0] }), 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(2, 6)
    expect(arrow.at.z).toBeCloseTo(-1 - (0.3 + half), 6)
  })

  it("puts a cone's arrows on the circle, at the base", () => {
    const arrow = overhangArrow(tower(), 0, BASE)!
    expect(arrow.at.z).toBeCloseTo(-(2 + 0.3 + half), 6)
    expect(arrow.at.y).toBeCloseTo(BASE, 9)
    expect(overhangArrowCount(tower())).toBe(2)
  })

  it("puts a gable's eave arrow on its slope's eave, which dips by that slope's pitch", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.8, 0.3, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    // Edge 0 (z = 0) is slope A's eave: 1.5 + 0.875 from the middle, the ridge ridgeAcross from it.
    const a = overhangArrow(shape, 0, BASE)!
    const run = 1.5 + 0.8 + half + ridgeAcross
    expect(a.at.z).toBeCloseTo(-(0.8 + half), 9)
    expect(a.at.y).toBeCloseTo(BASE + ridgeHeight - run * Math.tan((50 * Math.PI) / 180), 9)
    const b = overhangArrow(shape, 2, BASE)!
    expect(b.at.y).toBeCloseTo(BASE + ridgeHeight - (1.5 + 0.3 + half - ridgeAcross) * Math.tan((35 * Math.PI) / 180), 9)
  })

  it("puts a gable's end arrow at the ridge's end, at the ridge's height", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35, overhangs: [0.3, 0.6, 0.3, 0.3] })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    const arrow = overhangArrow(shape, 1, BASE)!
    expect(arrow.at.x).toBeCloseTo(4 + 0.6 + half, 9)
    expect(arrow.at.z).toBeCloseTo(1.5 + ridgeAcross, 9)
    expect(arrow.at.y).toBeCloseTo(BASE + ridgeHeight, 9)
    expect(arrow.direction).toEqual({ x: 1, y: 0, z: 0 })
  })

  it("knows which edge is which from the frame, not the order of the points", () => {
    // Started at another corner: the ridge runs along z, and edge 0 (x = 4) is an eave.
    const turned = gable({ nodes: [at(4, 0), at(4, 3), at(0, 3), at(0, 0)], overhangs: [0.8, 0.3, 0.3, 0.3] })
    const arrow = overhangArrow(turned, 0, BASE)!
    expect(arrow.at.x).toBeCloseTo(4 + 0.8 + half, 9)
    expect(arrow.direction).toEqual({ x: 1, y: 0, z: 0 })
  })
})

describe("gablePitchArrow", () => {
  it("sits halfway between the ridge and the eave, on the slope, pointing up it toward the ridge", () => {
    const shape = gable({ pitchDeg: 50, pitchDegB: 35 })
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    const a = gablePitchArrow(shape, BASE, 0)!
    const eaveA = -(1.5 + 0.3 + half)
    expect(a.at.z).toBeCloseTo(1.5 + (ridgeAcross + eaveA) / 2, 9)
    expect(a.at.x).toBeCloseTo(2, 9)
    expect(a.at.y).toBeCloseTo(BASE + ridgeHeight - ((ridgeAcross - eaveA) / 2) * Math.tan((50 * Math.PI) / 180), 9)
    const rad = (50 * Math.PI) / 180
    expect(a.direction.z).toBeCloseTo(Math.cos(rad), 9)
    expect(a.direction.y).toBeCloseTo(Math.sin(rad), 9)
    expect(a.run).toBeCloseTo((ridgeAcross - eaveA) / 2, 9)
    const b = gablePitchArrow(shape, BASE, 1)!
    expect(b.direction.z).toBeLessThan(0)
    expect(b.direction.y).toBeCloseTo(Math.sin((35 * Math.PI) / 180), 9)
  })
})

describe("pitchAfterDrag", () => {
  it("stays put when not dragged, grows when pulled up the slope, shrinks when pushed down", () => {
    expect(pitchAfterDrag(1, 35, 0)).toBeCloseTo(35, 9)
    expect(pitchAfterDrag(1, 35, 0.3)).toBeGreaterThan(35)
    expect(pitchAfterDrag(1, 35, -0.3)).toBeLessThan(35)
  })

  it("makes the arrow's height follow the pointer: tan(pitch) · run rises by along · sin(pitch)", () => {
    const rad = (35 * Math.PI) / 180
    const next = (pitchAfterDrag(1.2, 35, 0.4) * Math.PI) / 180
    expect(Math.tan(next) * 1.2).toBeCloseTo(Math.tan(rad) * 1.2 + 0.4 * Math.sin(rad), 9)
  })

  it("may leave the pitch range, for the arrow's rule to hold it", () => {
    expect(pitchAfterDrag(1, 35, 50)).toBeGreaterThan(ROOF_PITCH_MAX)
    expect(pitchAfterDrag(1, 35, -50)).toBeLessThan(ROOF_PITCH_MIN)
  })
})

describe("apexArrow", () => {
  it("sits at a cone's apex pointing up, with the cone's run", () => {
    const arrow = apexArrow(tower({ pitchDeg: 45 }), BASE)!
    expect(arrow.at.x).toBeCloseTo(0, 6)
    expect(arrow.at.y).toBeCloseTo(BASE + 2 + 0.3 + half, 6)
    expect(arrow.direction).toEqual({ x: 0, y: 1, z: 0 })
    expect(arrow.run).toBeCloseTo(2 + 0.3 + half, 6)
  })

  it("is none for a roof that is not a cone", () => {
    expect(apexArrow(roof(), BASE)).toBeNull()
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
