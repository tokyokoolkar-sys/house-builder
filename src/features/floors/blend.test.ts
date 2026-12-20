// v46 (SPEC v46 rules 21-23): Smooth blend across floors, checked against groups whose answer is known in closed form.
// k = 1 − π/4: what one right-angled corner rounded by R takes off (or, turned the other way, adds), per R².
import { describe, expect, it, vi } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { isSimplePolygon, signedArea } from '../../core/geometry'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { blendedOutline, followsDrag, touching } from './blend'
import { endLatch, isLatched } from './blendDrag'
import { drawnOutline, grownOutline } from './flush'

const K = 1 - Math.PI / 4
const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const area = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))
let made = 0
const floor = (nodes: Vec2[], extra: Partial<FloorShape> = {}): FloorShape => ({
  id: `f${made++}`,
  levelId: 'ground',
  nodes,
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
  smoothBlend: true,
  ...extra,
})
/** A house of these floors (no walls), and each floor's drawn outline in it, in order. */
function drawn(...floors: FloorShape[]): { doc: HouseDoc; out: Vec2[][] } {
  const doc = docWith({})
  for (const f of floors) doc.floors[f.id] = f
  return { doc, out: floors.map((f) => drawnOutline(doc, doc.floors[f.id])) }
}

describe('Smooth blend across floors (SPEC v46 rules 21, 22)', () => {
  it('two squares side by side fuse: each keeps its seam straight and rounds its two outer corners', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1 }))
    for (const share of out) {
      expect(area(share)).toBeCloseTo(16 - 2 * K, 2)
      expect(isSimplePolygon(share)).toBe(true)
    }
    // The seam: both shares run the whole of x = 4, from z = 0 to 4.
    for (const share of out) {
      const seam = share.filter((p) => Math.abs(p.x - 4) < 1e-6).map((p) => p.z)
      expect(Math.min(...seam)).toBeCloseTo(0, 6)
      expect(Math.max(...seam)).toBeCloseTo(4, 6)
    }
  })

  it('a stem on a bar: the junction corners fill, split down their middle, each half to the floor it runs along', () => {
    const R = 0.5
    const { out } = drawn(floor(rect(0, 0, 8, 2), { roundness: R }), floor(rect(3, 2, 5, 6), { roundness: R }))
    const [bar, stem] = out
    expect(area(stem)).toBeCloseTo(8 - K * R * R, 3)
    expect(area(bar)).toBeCloseTo(16 - 3 * K * R * R, 3)
  })

  it('a corner takes the larger Roundness of the two floors its runs lie on', () => {
    const { out } = drawn(floor(rect(0, 0, 8, 2), { roundness: 0.25 }), floor(rect(3, 2, 5, 6), { roundness: 1 }))
    const [bar, stem] = out
    // The junction fills are rounded by 1 (the stem's), each split half and half.
    expect(area(stem)).toBeCloseTo(8 - 2 * K + K, 3)
    expect(area(bar)).toBeCloseTo(16 - 4 * K * 0.0625 + K, 3)
  })

  it('the shares of a group with no overlap add up to its rounded union', () => {
    const R = 0.5
    const { out } = drawn(floor(rect(0, 0, 8, 2), { roundness: R }), floor(rect(3, 2, 5, 6), { roundness: R }), floor(rect(5, 4, 9, 6), { roundness: R }))
    const total = out.reduce((sum, share) => sum + area(share), 0)
    // The union: 16 + 8 + 8. Its corners: the bar's 4 less the one the stem meets... walked round: (0,0) (8,0) (8,2)
    // convex, (5,2) (5,4) concave, (9,4) (9,6) (3,6) convex, (3,2) concave, (0,2) convex: 7 convex, 3 concave.
    expect(total).toBeCloseTo(32 - 7 * K * R * R + 3 * K * R * R, 3)
  })

  it('a floor with Smooth blend off never fuses: the blended one keeps its corners at it square', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { smoothBlend: undefined }))
    const [blended, plain] = out
    expect(area(blended)).toBeCloseTo(16 - 2 * K, 2)
    expect(blended).toContainEqual({ x: 4, z: 0 })
    expect(blended).toContainEqual({ x: 4, z: 4 })
    expect(plain).toEqual(rect(4, 0, 8, 4))
  })

  it('floors at different heights never fuse: each keeps its step, square where they touch', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1, height: 0.3 }))
    for (const share of out) expect(area(share)).toBeCloseTo(16 - 2 * K, 2)
    expect(out[0]).toContainEqual({ x: 4, z: 0 })
  })

  it('separate floors stay separate: each rounds alone', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(6, 0, 10, 4), { roundness: 1 }))
    for (const share of out) expect(area(share)).toBeCloseTo(16 - 4 * K, 2)
  })

  it('a gap under a millimetre is closed; a stem 0.3 mm into the bar fuses the same', () => {
    const R = 0.5
    for (const bottom of [2.0003, 1.9997]) {
      const { out } = drawn(floor(rect(0, 0, 8, 2), { roundness: R }), floor(rect(3, bottom, 5, 6), { roundness: R }))
      const [bar, stem] = out
      expect(area(bar)).toBeCloseTo(16 - 3 * K * R * R, 2)
      expect(area(stem)).toBeGreaterThan(8 - K * R * R - 0.01)
      expect(isSimplePolygon(stem)).toBe(true)
    }
    expect(touching(rect(0, 0, 8, 2), rect(3, 2.0009, 5, 6))).toBe(true)
    expect(touching(rect(0, 0, 8, 2), rect(3, 2.0011, 5, 6))).toBe(false)
  })

  it('floors that touch at one point only keep that corner square and round the rest', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 4, 8, 8), { roundness: 1 }))
    for (const share of out) {
      expect(area(share)).toBeCloseTo(16 - 3 * K, 2)
      expect(share).toContainEqual({ x: 4, z: 4 })
      expect(isSimplePolygon(share)).toBe(true)
    }
  })

  it('floors round a courtyard: the union has a hole, whose corners round too', () => {
    const R = 0.5
    const ring = [rect(0, 0, 6, 1), rect(5, 1, 6, 6), rect(0, 5, 5, 6), rect(0, 1, 1, 5)].map((nodes) => floor(nodes, { roundness: R }))
    const { out } = drawn(...ring)
    for (const share of out) expect(isSimplePolygon(share)).toBe(true)
    const total = out.reduce((sum, share) => sum + area(share), 0)
    // 36 − 16 = 20; the 4 outer corners lose kR² each; the hole's 4 corners, turned against the floor, add kR² each.
    expect(total).toBeCloseTo(20, 2)
  })
})

describe('Smooth blend across floors, with walls, overlaps and drags', () => {
  const HALF = WALL_THICKNESS / 2
  it('a group against a wall keeps its corners there square; the free corners round', () => {
    const doc = docWith({ n: [-1, 0, 9, 0] })
    const [a, b] = [floor(rect(0, HALF, 4, 4), { roundness: 1 }), floor(rect(4, HALF, 8, 4), { roundness: 1 })]
    Object.assign(doc.floors, { [a.id]: a, [b.id]: b })
    const [left, right] = [drawnOutline(doc, a), drawnOutline(doc, b)]
    expect(left).toContainEqual({ x: 0, z: HALF })
    expect(right).toContainEqual({ x: 8, z: HALF })
    for (const share of [left, right]) expect(area(share)).toBeCloseTo(4 * (4 - HALF) - K, 2)
  })

  it('floors that cross: each share holds the middle, the four fills go half to each', () => {
    const R = 0.5
    const { out } = drawn(floor(rect(0, 2, 8, 4), { roundness: R }), floor(rect(3, 0, 5, 6), { roundness: R }))
    for (const share of out) expect(isSimplePolygon(share)).toBe(true)
    // The plus: 24, its 8 outer corners rounded away, its 4 inner ones filled; the 2 × 2 middle is in both shares.
    expect(out[0].length + out[1].length).toBeGreaterThan(40)
    expect(area(out[0]) + area(out[1])).toBeCloseTo(24 - 8 * K * R * R + 4 * K * R * R + 4, 3)
  })

  it('a floor dragged clear of its group rounds alone; dragged back, it fuses again', () => {
    const { doc } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1 }))
    const moving = Object.values(doc.floors)[1]
    expect(area(drawnOutline(doc, { ...moving, nodes: rect(6, 0, 10, 4) }))).toBeCloseTo(16 - 4 * K, 2)
    expect(area(drawnOutline(doc, { ...moving, nodes: rect(4, 0, 8, 4) }))).toBeCloseTo(16 - 2 * K, 2)
  })
})

describe('dragging a blended floor (SPEC v46 rule 26)', () => {
  const grow = () => grownOutline

  it('a floor of the group follows another being dragged: dragged clear, it rounds alone', () => {
    const { doc } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1 }))
    const [a, b] = Object.values(doc.floors)
    const live = { ...b, nodes: rect(6, 0, 10, 4) }
    const g = grownOutline(doc, a)
    expect(area(blendedOutline(doc, a, g, grow()))).toBeCloseTo(16 - 2 * K, 2)
    expect(area(blendedOutline(doc, a, g, grow(), live))).toBeCloseTo(16 - 4 * K, 2)
    expect(followsDrag(doc, a.id, live)).toBe(true)
    expect(followsDrag(doc, a.id, { ...b, nodes: rect(30, 0, 34, 4) })).toBe(true) // still near where it was
  })

  it('a far floor never follows; a chain\'s far end follows through its group', () => {
    const { doc } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1 }), floor(rect(8, 0, 12, 4), { roundness: 1 }), floor(rect(20, 0, 24, 4), { roundness: 1 }))
    const [a, , c, far] = Object.values(doc.floors)
    const live = { ...c, nodes: rect(8, 0.5, 12, 4.5) }
    expect(followsDrag(doc, far.id, live)).toBe(false)
    expect(followsDrag(doc, a.id, live)).toBe(true)
  })

  it('once rounding the group takes longer than 5 ms on two moves in a row, the drag draws unrounded until let go', () => {
    // c stands 0.3 m off b: near enough to follow the drag, never in its group.
    const { doc } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(4, 0, 8, 4), { roundness: 1 }), floor(rect(8.3, 0, 10, 4), { roundness: 1 }))
    const [a, b, c] = Object.values(doc.floors)
    const live = { ...b, nodes: rect(4, 0.5, 8, 4.5) }
    const g = grownOutline(doc, live)
    let clock = 0
    const slow = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10))
    try {
      expect(blendedOutline(doc, live, g, grow()).length).toBeGreaterThan(4)
      expect(isLatched(b)).toBe(false) // one slow move is no measure
      expect(blendedOutline(doc, { ...live }, g, grow()).length).toBeGreaterThan(4)
      expect(isLatched(b)).toBe(true)
      expect(blendedOutline(doc, { ...live }, g, grow())).toBe(g)
      // Its group draws unrounded with it; a floor that only came near keeps its own rounding (review).
      const [ga, gc] = [grownOutline(doc, a), grownOutline(doc, c)]
      expect(blendedOutline(doc, a, ga, grow(), live)).toBe(ga)
      expect(blendedOutline(doc, c, gc, grow(), live).length).toBeGreaterThan(4)
    } finally {
      slow.mockRestore()
      endLatch()
    }
    expect(blendedOutline(doc, { ...live }, g, grow()).length).toBeGreaterThan(4)
  })
})

// v46 phase D review: outlines a hair apart, inlays, and a run two floors share.
describe('Smooth blend across floors: what the first cut got wrong', () => {
  const R = 0.5
  const maxX = (ring: readonly Vec2[]) => Math.max(...ring.map((p) => p.x))
  const minX = (ring: readonly Vec2[]) => Math.min(...ring.map((p) => p.x))

  it('floors overlapping by 0.3 mm keep their seam closed and square', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: R }), floor(rect(3.9997, 0, 8, 4), { roundness: R }))
    const [a, b] = out
    expect(maxX(a)).toBeGreaterThanOrEqual(minX(b))
    expect(area(a)).toBeCloseTo(16 - 2 * K * R * R, 2)
    expect(area(b)).toBeCloseTo(16 - 2 * K * R * R, 2)
  })

  it('offset floors 0.3 mm over or 0.5 mm apart still fuse, never falling back', () => {
    for (const x of [3.9997, 4.0005]) {
      const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: R }), floor(rect(x, 2, 8, 6), { roundness: R }))
      for (const share of out) {
        expect(share.length).toBeGreaterThan(4)
        expect(isSimplePolygon(share)).toBe(true)
      }
      expect(maxX(out[0])).toBeGreaterThanOrEqual(minX(out[1]) - 1e-9)
    }
  })

  it('floors 0.3 mm apart at one corner meet there: that corner square, the rest round', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: R }), floor(rect(4.0003, 4.0003, 8, 8), { roundness: R }))
    for (const share of out) expect(area(share)).toBeCloseTo(16 - 3 * K * R * R, 2)
  })

  it('an inlay in a corner keeps that corner and is never lost; the rest of the group rounds', () => {
    const { out } = drawn(floor(rect(0, 0, 0.5, 0.5), { roundness: 2 }), floor(rect(0, 0, 4, 4), { roundness: 2 }))
    const [inlay, outer] = out
    expect(area(inlay)).toBeCloseTo(0.25, 6)
    expect(area(outer)).toBeCloseTo(16 - 3 * K * 4, 2)
  })

  it('two floors alike (one duplicated in place) round as one (review)', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(0, 0, 4, 4), { roundness: 1 }))
    for (const share of out) expect(area(share)).toBeCloseTo(16 - 4 * K, 2)
  })

  it('an inlay in a corner of two floors alike still keeps its corner (review)', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(0, 0, 0.5, 0.5), { roundness: 1 }))
    expect(area(out[0])).toBeCloseTo(16 - 3 * K, 2)
    expect(area(out[2])).toBeCloseTo(0.25, 6)
  })

  it('a corner both floors run along takes the larger Roundness, whichever is drawn on top', () => {
    const { out } = drawn(floor(rect(0, 0, 4, 4), { roundness: 1 }), floor(rect(0, 0, 2, 6), { roundness: 0 }))
    for (const share of out) expect(share.every((p) => Math.hypot(p.x, p.z) > 0.2)).toBe(true)
  })
})
