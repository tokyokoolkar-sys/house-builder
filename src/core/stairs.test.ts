import { describe, expect, it } from 'vitest'
import { STAIR_MAX_RISE, STAIR_TREAD } from './constants'
import { isSimplePolygon, signedArea } from './geometry'
import { stairArrival, stairFootprint, stairLength, stairPlan, stairRise, stairRisers, stairSplit, type StairShape } from './stairs'
import type { Side, Stair, StairKind } from './types'

describe('stair size', () => {
  it.each([
    [3, 17],
    [2.4, 14],
    [2.7, 15],
    [4, 23],
    [3.06, 17],
    [3.07, 18],
  ])('a %d m level needs %d risers', (height, risers) => {
    expect(stairRisers(height)).toBe(risers)
  })

  it.each([2.4, 2.5, 3, 3.3, 3.9, 4])('never lets a step rise more than 18 cm (%d m)', (height) => {
    expect(stairRise(height)).toBeLessThanOrEqual(STAIR_MAX_RISE + 1e-9)
    expect(stairRise(height) * stairRisers(height)).toBeCloseTo(height)
  })

  it('is one tread shorter than its risers: about 4.5 m for 3 m', () => {
    expect(stairLength(3)).toBeCloseTo(16 * 0.28)
  })
})

describe('stairFootprint', () => {
  const corners = (dir: 0 | 1 | 2 | 3) => stairFootprint({ going: undefined, at: { x: 1, z: 2 }, dir, width: 1 }, 3)
  const length = 16 * 0.28

  it('runs from the foot along +x, half the width to each side', () => {
    const [a, b, c, d] = corners(0)
    expect(a).toEqual({ x: 1, z: 2.5 })
    expect(b.x).toBeCloseTo(1 + length)
    expect(b.z).toBeCloseTo(2.5)
    expect(c.x).toBeCloseTo(1 + length)
    expect(c.z).toBeCloseTo(1.5)
    expect(d).toEqual({ x: 1, z: 1.5 })
  })

  it.each([
    [1, { x: 1, z: 2 + length }],
    [2, { x: 1 - length, z: 2 }],
    [3, { x: 1, z: 2 - length }],
  ] as const)('climbs the way dir %d says', (dir, head) => {
    const [a, b, c, d] = corners(dir)
    const mid = { x: (b.x + c.x) / 2, z: (b.z + c.z) / 2 }
    expect(mid.x).toBeCloseTo(head.x)
    expect(mid.z).toBeCloseTo(head.z)
    expect(Math.hypot(a.x - d.x, a.z - d.z)).toBeCloseTo(1)
  })

  it('winds the same way for every direction', () => {
    const area = (p: { x: number; z: number }[]) =>
      p.reduce((sum, q, i) => sum + q.x * p[(i + 1) % p.length].z - p[(i + 1) % p.length].x * q.z, 0) / 2
    const areas = ([0, 1, 2, 3] as const).map((dir) => area(corners(dir)))
    for (const a of areas) expect(a).toBeCloseTo(areas[0])
    expect(Math.abs(areas[0])).toBeCloseTo(length)
  })
})

// v12 (SPEC rules 6–8): L, U and spiral stairs.
const DIRS = [0, 1, 2, 3] as const
const TURNS: Side[] = ['left', 'right']
type Shape = Pick<Stair, 'at' | 'dir'> & StairShape
const shaped = (kind: StairKind, dir: Stair['dir'], turn: Side, width = 0.9): Shape => ({ at: { x: 1, z: 2 }, dir, width, kind, turn, going: undefined })

describe('stairPlan', () => {
  it('a straight 3 m stair: one flight of 17 risers, 16 treads, no landing', () => {
    const plan = stairPlan({ going: undefined, width: 1 }, 3)
    expect(plan.kind).toBe('straight')
    expect(plan.flights).toHaveLength(1)
    expect(plan.flights[0]).toMatchObject({ risers: 17, bottom: 0, top: 3 })
    expect(plan.landings).toEqual([])
  })

  it.each(['l', 'u'] as const)('an %s for 3 m: 8 risers, the landing at 8 rises, then 9; the landing stands for one tread', (kind) => {
    const plan = stairPlan({ going: undefined, width: 0.9, kind }, 3)
    expect(plan.risers).toBe(17)
    const [first, second] = plan.flights
    expect(first.risers).toBe(8)
    expect(second.risers).toBe(9)
    const treads = plan.flights.reduce((sum, flight) => sum + flight.risers - 1, 0)
    // 7 + 8 treads and the landing: one fewer step than risers, as a straight stair.
    expect(treads + 1).toBe(16)
    expect(plan.landings[0].top).toBeCloseTo((8 * 3) / 17)
    expect(first.top).toBeCloseTo(plan.landings[0].top)
    expect(second.bottom).toBeCloseTo(plan.landings[0].top)
    expect(second.top).toBe(3)
  })

  it('takes its own split, kept within 2 … risers − 2', () => {
    expect(stairSplit({}, 3)).toBe(8)
    expect(stairSplit({ split: 5 }, 3)).toBe(5)
    expect(stairSplit({ split: 1 }, 3)).toBe(2)
    expect(stairSplit({ split: 16 }, 3)).toBe(15)
    expect(stairPlan({ going: undefined, width: 1, kind: 'l', split: 5 }, 3).flights.map((f) => f.risers)).toEqual([5, 12])
  })

  it('a spiral for 3 m: 16 treads, 30° apart, turning the way it says', () => {
    const left = stairPlan({ going: undefined, width: 0.9, kind: 'spiral', turn: 'left' }, 3).spiral!
    const right = stairPlan({ going: undefined, width: 0.9, kind: 'spiral', turn: 'right' }, 3).spiral!
    expect(left.treads).toHaveLength(16)
    expect(left.radius).toBeCloseTo(1)
    expect(left.post).toBe(0.1)
    expect(left.treads[1].angle).toBeCloseTo(-Math.PI / 6)
    expect(right.treads[1].angle).toBeCloseTo(Math.PI / 6)
    expect(right.treads[15].top).toBeCloseTo((16 * 3) / 17)
  })
})

describe('stairFootprint: v12 shapes', () => {
  const straightArea = signedArea(stairFootprint({ going: undefined, at: { x: 1, z: 2 }, dir: 0, width: 1 }, 3))
  // For 3 m: 8 risers then 9, so 7 treads (1.96 m) to the landing and 8 (2.24 m) after it.
  const a = 7 * STAIR_TREAD
  const b = 8 * STAIR_TREAD

  it('an L turning left, climbing +x from the origin, worked by hand', () => {
    const corners = stairFootprint({ going: undefined, at: { x: 0, z: 0 }, dir: 0, width: 0.9, kind: 'l', turn: 'left' }, 3)
    // Left of someone climbing +x is -z. Foot-right first, as the straight stair.
    const expected = [
      [0, 0.45],
      [a + 0.9, 0.45],
      [a + 0.9, -0.45 - b],
      [a, -0.45 - b],
      [a, -0.45],
      [0, -0.45],
    ]
    expect(corners).toHaveLength(6)
    corners.forEach((p, i) => {
      expect(p.x).toBeCloseTo(expected[i][0])
      expect(p.z).toBeCloseTo(expected[i][1])
    })
    // Its arrival is the head of the second flight.
    const [[p, q]] = stairArrival({ going: undefined, at: { x: 0, z: 0 }, dir: 0, width: 0.9, kind: 'l', turn: 'left' }, 3)
    expect([p.x, p.z, q.x, q.z].map((v) => Number(v.toFixed(6)))).toEqual([a, -0.45 - b, a + 0.9, -0.45 - b].map((v) => Number(v.toFixed(6))))
  })

  it.each(DIRS.flatMap((dir) => TURNS.map((turn) => [dir, turn] as const)))('dir %d turning %s: L, U and spiral areas, simple and wound as a straight stair', (dir, turn) => {
    const cases: [StairKind, number, number][] = [
      // L: first flight, the square landing, the second flight. U: the landing is two flights wide.
      ['l', 0.9 * (a + 0.9 + b), 6],
      ['u', 0.9 * (a + b + 1.8), 6],
      // 24 sides drawn round the 1 m circle.
      ['spiral', 24 * Math.tan(Math.PI / 24), 24],
    ]
    for (const [kind, area, corners] of cases) {
      const outline = stairFootprint(shaped(kind, dir, turn), 3)
      expect(outline).toHaveLength(corners)
      expect(isSimplePolygon(outline)).toBe(true)
      expect(Math.abs(signedArea(outline))).toBeCloseTo(area)
      expect(Math.sign(signedArea(outline))).toBe(Math.sign(straightArea))
    }
  })

  it('an L turns to its own side: right of +z climbing is -x', () => {
    const right = stairFootprint(shaped('l', 1, 'right'), 3)
    const left = stairFootprint(shaped('l', 1, 'left'), 3)
    expect(Math.min(...right.map((p) => p.x))).toBeCloseTo(1 - 0.45 - b)
    expect(Math.max(...left.map((p) => p.x))).toBeCloseTo(1 + 0.45 + b)
  })

  it('a U runs back beside the first flight with no gap, past the foot when its second flight is longer', () => {
    const outline = stairFootprint({ going: undefined, at: { x: 0, z: 0 }, dir: 0, width: 0.9, kind: 'u', turn: 'right' }, 3)
    expect(Math.min(...outline.map((p) => p.x))).toBeCloseTo(a - b)
    expect(Math.max(...outline.map((p) => p.z))).toBeCloseTo(1.35)
    expect(Math.min(...outline.map((p) => p.z))).toBeCloseTo(-0.45)
  })

  it('a spiral arrives along the two sides of its last tread', () => {
    const edges = stairArrival({ going: undefined, at: { x: 0, z: 0 }, dir: 0, width: 0.9, kind: 'spiral', turn: 'right' }, 3)
    expect(edges).toHaveLength(2)
    // The last of 16 treads points 15 × 30° = 450°, i.e. +z.
    const mid = edges[0][1]
    expect(mid.x).toBeCloseTo(0)
    expect(mid.z).toBeCloseTo(1 / Math.cos(Math.PI / 24))
  })

  it('an old stair (no kind, no turn) is the straight one, unchanged to the bit', () => {
    const old = stairFootprint({ going: undefined, at: { x: 1.3, z: -2.7 }, dir: 3, width: 1.1 }, 3.2)
    const along = { x: 0, z: -1 }
    const right = { x: -along.z, z: along.x }
    const length = stairLength(3.2)
    const corner = (forward: number, side: number) => ({
      x: 1.3 + along.x * forward + right.x * side,
      z: -2.7 + along.z * forward + right.z * side,
    })
    expect(old).toEqual([corner(0, 0.55), corner(length, 0.55), corner(length, -0.55), corner(0, -0.55)])
    expect(stairFootprint({ going: undefined, at: { x: 1.3, z: -2.7 }, dir: 3, width: 1.1, kind: 'straight' }, 3.2)).toEqual(old)
  })
})
