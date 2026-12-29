import { afterEach, describe, expect, it } from 'vitest'
import { WALL_GRID_STEP } from '../../core/constants'
import { useUI } from '../../core/ui'
import type { Vec2 } from '../../core/types'
import {
  curveSegments,
  dragEnd,
  freeEndAt,
  ghostLabel,
  layOut,
  roomSegments,
  roomSegmentsTurned,
  sizedDrag,
  snapPoint,
  turnedAxes,
  turnedEnd,
  wallSegments,
  wallTurnAt,
  type Catch,
} from './drawing'
import { at, docWith, wall } from './testDocs'
import { wallLeftNormal } from './wallMath'
import { LOT_DEFAULT } from '../../core/constants'

const LOT_HALF = LOT_DEFAULT / 2

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

describe('snapPoint', () => {
  it('rounds to the 1 m grid', () => {
    expect(snapPoint(LOT24, at(1.4, -2.6))).toEqual(at(1, -3))
  })

  it('stays on the lot', () => {
    expect(snapPoint(LOT24, at(40, -13.2))).toEqual(at(12, -12))
  })
})

describe('dragEnd', () => {
  it.each<[string, [number, number], [number, number]]>([
    ['0°', [3.2, 0.9], [3, 0]],
    ['45°', [3.2, 1.8], [3, 3]],
    ['90°', [0.9, 3.2], [0, 3]],
    ['135°', [-2.8, 3.1], [-3, 3]],
    ['180°', [-3.1, -0.4], [-3, 0]],
    ['225°', [-1.8, -3.2], [-3, -3]],
    ['270°', [0.4, -3.2], [0, -3]],
    ['315°', [2.2, -1.9], [2, -2]],
  ])('snaps a wall drag to the %s ray', (_angle, [px, pz], [x, z]) => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(px, pz))).toEqual(at(x, z))
  })

  it('judges the direction on the raw pointer, before snapping', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(1.4, 1.45))).toEqual(at(1, 1))
  })

  it("takes the ray's grid point nearest the pointer's projection", () => {
    // (4, 1.9) projects to 2.95 diagonal steps.
    expect(dragEnd(LOT24, 'wall', at(1, 1), at(5, 2.9))).toEqual(at(4, 4))
  })

  it('ends on the nearest grid point, at any angle, with Shift', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), true)).toEqual(at(3, 2))
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(30, 2.2), true)).toEqual(at(12, 2))
  })

  it('lets a room corner move on both axes', () => {
    expect(dragEnd(LOT24, 'room', at(0, 0), at(3.2, 1.8))).toEqual(at(3, 2))
  })

  it('clamps a release outside the lot', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(30, 2))).toEqual(at(12, 0))
  })

  it('stops a ray that leaves the lot at its last grid point inside, still on the ray', () => {
    expect(dragEnd(LOT24, 'wall', at(9, 4), at(20, 15))).toEqual(at(12, 7))
    expect(dragEnd(LOT24, 'wall', at(-3, -10), at(-9, -16))).toEqual(at(-5, -12))
  })

  it('keeps to hundredths a wall begun with Alt held and ended without it', () => {
    expect(dragEnd(LOT24, 'wall', at(-7.27, 8.13), at(-2.61, 8.2))).toEqual(at(-2.27, 8.13))
    expect(dragEnd(LOT24, 'wall', at(-7.27, 8.13), at(-2.2, 3.1))).toEqual(at(-2.27, 3.13))
    // Off the ray's own axis a start is kept to the last digit: a wall from a corner goes on straight from it.
    expect(dragEnd(LOT24, 'wall', at(0.1 + 0.2, 1 / 3), at(3.2, 0.4)).z).toBe(1 / 3)
  })

  it('goes nowhere for a pointer back at the start', () => {
    expect(dragEnd(LOT24, 'wall', at(2, 2), at(2.2, 2.1))).toEqual(at(2, 2))
    expect(dragEnd(LOT24, 'wall', at(2, 2), at(2, 2))).toEqual(at(2, 2))
  })

  it('cannot leave the lot from its corner', () => {
    expect(dragEnd(LOT24, 'wall', at(12, 12), at(15, 15))).toEqual(at(12, 12))
  })
})

describe('segments', () => {
  it('makes one wall from start to end', () => {
    expect(wallSegments(at(0, 0), at(3, 0))).toEqual([[at(0, 0), at(3, 0)]])
  })

  it('makes nothing from a zero-length wall', () => {
    expect(wallSegments(at(1, 1), at(1, 1))).toEqual([])
  })

  it('makes the same four sides whichever corners were dragged', () => {
    const sides = [
      [at(0, 0), at(4, 0)],
      [at(4, 0), at(4, 3)],
      [at(4, 3), at(0, 3)],
      [at(0, 3), at(0, 0)],
    ]
    expect(roomSegments(at(0, 0), at(4, 3))).toEqual(sides)
    expect(roomSegments(at(4, 3), at(0, 0))).toEqual(sides)
    expect(roomSegments(at(0, 3), at(4, 0))).toEqual(sides)
  })

  it('winds a room so that the left side of every wall faces outside', () => {
    for (const [i, [a, b]] of roomSegments(at(-2, -2), at(2, 2)).entries()) {
      const left = wallLeftNormal(wall(String(i), [a.x, a.z, b.x, b.z]))
      // The room is centred on the origin, so outward is away from it.
      expect(left.x * (a.x + b.x) + left.z * (a.z + b.z)).toBeGreaterThan(0)
    }
  })

  it('makes nothing from a rectangle with no width or no depth', () => {
    expect(roomSegments(at(0, 0), at(0, 3))).toEqual([])
    expect(roomSegments(at(0, 0), at(4, 0))).toEqual([])
  })
})

describe('ghostLabel', () => {
  it('gives an axis wall its length alone', () => {
    expect(ghostLabel('wall', at(0, 0), at(0, -4))).toBe('4 m')
    expect(ghostLabel('wall', at(3, 1), at(-1, 1))).toBe('4 m')
  })

  it.each<[[number, number], string]>([
    // Counter-clockwise from +x seen from above, where -z is up the screen.
    [[3, -3], '4.24 m · 45°'],
    [[-3, 3], '4.24 m · 45°'],
    [[3, 3], '4.24 m · 135°'],
    [[3, -4], '5 m · 53°'],
    [[2, -1], '2.24 m · 27°'],
    // 179.6° rounds to the same line as 0°.
    [[-150, 1], '150 m · 0°'],
  ])('adds the angle to a slanted wall ending at %j', ([x, z], label) => {
    expect(ghostLabel('wall', at(0, 0), at(x, z))).toBe(label)
  })

  it('gives a room its width and depth', () => {
    expect(ghostLabel('room', at(2, 2), at(-2, -1))).toBe('4 × 3 m')
  })
})

describe('the wall grid size (SPEC v9 Q15)', () => {
  afterEach(() => useUI.getState().setGridSizes({ wall: WALL_GRID_STEP }))

  it('snaps ends to half metres, and to quarters', () => {
    useUI.getState().setGridSizes({ wall: 0.5 })
    expect(snapPoint(LOT24, at(1.3, -2.6))).toEqual(at(1.5, -2.5))
    useUI.getState().setGridSizes({ wall: 0.25 })
    expect(snapPoint(LOT24, at(1.3, -2.6))).toEqual(at(1.25, -2.5))
  })

  it('steps along a ray by the size, and still stops on the lot', () => {
    useUI.getState().setGridSizes({ wall: 0.5 })
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 0.9))).toEqual(at(3, 0))
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(1.8, 1.65))).toEqual(at(1.5, 1.5))
    expect(dragEnd(LOT24, 'wall', at(11, 0), at(14, 0))).toEqual(at(12, 0))
    expect(dragEnd(LOT24, 'room', at(0, 0), at(3.3, 1.8))).toEqual(at(3.5, 2))
  })
})
describe('a wall end with an object caught (SPEC v11 rule 1)', () => {
  const exact = (x: number, z: number): Catch => ({ at: at(x, z), exact: true })
  const line = (x: number, z: number): Catch => ({ at: at(x, z), exact: false })

  it('goes exactly to a point or crossing caught, even off the 45-degree ray', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), false, exact(3.4, 1.6))).toEqual(at(3.4, 1.6))
  })

  it('keeps the 45-degree ray for a catch on a single line', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), false, line(3.4, 1.6))).toEqual(at(3, 3))
  })

  it('keeps the 45-degree ray with no catch', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), false, null)).toEqual(at(3, 3))
  })

  it('takes the catch with Shift, on a line too, as a room does', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), true, exact(3.4, 1.6))).toEqual(at(3.4, 1.6))
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), true, line(3.4, 1.6))).toEqual(at(3.4, 1.6))
    expect(dragEnd(LOT24, 'room', at(0, 0), at(3.2, 1.8), false, line(3.4, 1.6))).toEqual(at(3.4, 1.6))
  })

  it('falls back to the grid for Shift or a room with no catch', () => {
    expect(dragEnd(LOT24, 'wall', at(0, 0), at(3.2, 1.8), true, null)).toEqual(at(3, 2))
    expect(dragEnd(LOT24, 'room', at(0, 0), at(3.2, 1.8), false, null)).toEqual(at(3, 2))
  })
})

describe('sizedDrag', () => {
  it('takes a wall to the typed length along the drag', () => {
    const drag = sizedDrag(LOT24, 'wall', { start: { x: 0, z: 0 }, end: { x: 0, z: -3 } }, { a: 4.2 })
    expect(drag.start).toEqual({ x: 0, z: 0 })
    expect(drag.end.x).toBeCloseTo(0, 12)
    expect(drag.end.z).toBeCloseTo(-4.2, 12)
  })

  it('takes a room to a by b, and a plain size to a square, towards the pointer', () => {
    expect(sizedDrag(LOT24, 'room', { start: { x: 0, z: 0 }, end: { x: 2, z: 2 } }, { a: 4, b: 3 }).end).toEqual({ x: 4, z: 3 })
    expect(sizedDrag(LOT24, 'room', { start: { x: 0, z: 0 }, end: { x: 2, z: 2 } }, { a: 5 }).end).toEqual({ x: 5, z: 5 })
    expect(sizedDrag(LOT24, 'room', { start: { x: 0, z: 0 }, end: { x: -2, z: -1 } }, { a: 4, b: 3 }).end).toEqual({ x: -4, z: -3 })
  })

  it('stands without a size, and clamps to the lot', () => {
    const drag = { start: { x: 0, z: 0 }, end: { x: 0, z: -3 } }
    expect(sizedDrag(LOT24, 'wall', drag, null)).toBe(drag)
    expect(sizedDrag(LOT24, 'wall', { start: { x: 10, z: 0 }, end: { x: 11, z: 0 } }, { a: 9 }).end.x).toBeLessThanOrEqual(12)
  })
})

describe('sized drags at the lot edge', () => {
  it('shortens a 30 degree wall to the lot edge along its own direction, never bending it', () => {
    const angle = Math.PI / 6
    const drag = sizedDrag(LOT24, 'wall', { start: { x: 0, z: 0 }, end: { x: 3 * Math.cos(angle), z: 3 * Math.sin(angle) } }, { a: 999 })
    expect(Math.max(Math.abs(drag.end.x), Math.abs(drag.end.z))).toBeCloseTo(LOT_HALF, 9)
    expect(Math.atan2(drag.end.z, drag.end.x)).toBeCloseTo(angle, 9)
  })
})

describe('room label', () => {
  it('rounds an off-grid side like the other labels', () => {
    expect(ghostLabel('room', { x: 0, z: 0 }, { x: 4.199999999999999, z: 3 })).toBe('4.2 × 3 m')
  })
})

const signedArea = (segments: ReturnType<typeof roomSegments>) =>
  segments.reduce((sum, [a, b]) => sum + (a.x * b.z - b.x * a.z), 0) / 2

/** The far corner of a turned room whose sides are p along u and q along v from `from`. */
const turnedCorner = (from: Vec2, turn: number, p: number, q: number): Vec2 => {
  const { u, v } = turnedAxes(turn)
  return { x: from.x + u.x * p + v.x * q, z: from.z + u.z * p + v.z * q }
}

describe('turned rooms (SPEC v19 rule 1)', () => {
  it('keeps the winding of the axis room at every turn', () => {
    const axis = Math.sign(signedArea(roomSegments(at(0, 0), at(3, 2))))
    for (const turn of [0, 15, 90, 200, 345]) {
      const sides = roomSegmentsTurned(at(0, 0), turnedCorner(at(0, 0), turn, 3, 2), turn)
      expect(sides).toHaveLength(4)
      expect(Math.sign(signedArea(sides))).toBe(axis)
    }
  })

  it('draws the same four sides as before at a quarter turn', () => {
    expect(roomSegmentsTurned(at(0, 0), at(4, 3), 0)).toEqual(roomSegments(at(0, 0), at(4, 3)))
    expect(roomSegmentsTurned(at(0, 0), at(4, 3), 90)).toEqual(roomSegments(at(0, 0), at(4, 3)))
  })

  it('runs every side along u or v', () => {
    const { u, v } = turnedAxes(30)
    for (const [a, b] of roomSegmentsTurned(at(0, 0), turnedCorner(at(0, 0), 30, 3, 2), 30)) {
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      const along = ((b.x - a.x) * u.x + (b.z - a.z) * u.z) / length
      const across = ((b.x - a.x) * v.x + (b.z - a.z) * v.z) / length
      expect(Math.max(Math.abs(along), Math.abs(across))).toBeCloseTo(1, 9)
    }
  })

  it('snaps the sides to the grid along u and v, not the corner to the grid', () => {
    const end = turnedEnd(LOT24, at(0, 0), turnedCorner(at(0, 0), 15, 3.2, 1.9), 15)
    expect(end.x).toBeCloseTo(turnedCorner(at(0, 0), 15, 3, 2).x, 9)
    expect(end.z).toBeCloseTo(turnedCorner(at(0, 0), 15, 3, 2).z, 9)
  })

  it('pulls the far corner in along its sides so that every corner stays on the lot', () => {
    const start = at(10, 0)
    const end = turnedEnd(LOT24, start, at(40, 2), 30)
    for (const [a, b] of roomSegmentsTurned(start, end, 30)) {
      for (const p of [a, b]) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(LOT_HALF + 1e-6)
        expect(Math.abs(p.z)).toBeLessThanOrEqual(LOT_HALF + 1e-6)
      }
    }
  })

  it('labels a turned room by its own sides', () => {
    expect(ghostLabel('room', at(0, 0), turnedCorner(at(0, 0), 30, 3, 2), 30)).toBe('3 × 2 m')
    expect(ghostLabel('room', at(0, 0), turnedCorner(at(0, 0), 30, -3, -2), 30)).toBe('3 × 2 m')
  })

  it('types sizes along u and v, with the room on the side the drag is', () => {
    const turnedSized = sizedDrag(LOT24, 'room', { start: at(0, 0), end: turnedCorner(at(0, 0), 30, 5, 5) }, { a: 4, b: 2 }, 30)
    expect(turnedSized.end.x).toBeCloseTo(turnedCorner(at(0, 0), 30, 4, 2).x, 9)
    expect(turnedSized.end.z).toBeCloseTo(turnedCorner(at(0, 0), 30, 4, 2).z, 9)
  })

  it('turns a room along a wall its press corner lies on, folded into [0, 90)', () => {
    const doc = docWith({ w1: [0, 0, 10 * Math.cos(Math.PI / 6), 10 * Math.sin(Math.PI / 6)] })
    expect(wallTurnAt(doc, 'ground', at(0, 0))).toBeCloseTo(30, 9)
    expect(wallTurnAt(doc, 'ground', at(4, 4 * Math.tan(Math.PI / 6)))).toBeCloseTo(30, 9)
    // A wall running on z is an axis room already.
    expect(wallTurnAt(docWith({ w1: [0, 0, 0, 5] }), 'ground', at(0, 2))).toBe(0)
    // Off the wall, nothing turns.
    expect(wallTurnAt(doc, 'ground', at(9, 0))).toBeNull()
  })

  it('lays every drag as today at quarter turns', () => {
    expect(layOut('room', at(0, 0), at(4, 3), 0, null)).toEqual(roomSegments(at(0, 0), at(4, 3)))
    expect(layOut('wall', at(0, 0), at(4, 3), 0, null)).toEqual(wallSegments(at(0, 0), at(4, 3)))
  })
})

describe('Curve walls (SPEC v19 rule 2)', () => {
  it('lays one arc that leaves the start along the tangent', () => {
    const sides = curveSegments(at(4, 0), at(4, 4), at(1, 0))
    expect(sides).toHaveLength(1)
    expect(sides![0][0]).toEqual(at(4, 0))
    expect(sides![0][1]).toEqual(at(4, 4))
    // A semicircle on the left of the tangent.
    expect(sides![0][2]).toBeCloseTo(2, 9)
  })

  it('lays nothing from a point to itself', () => {
    expect(curveSegments(at(4, 0), at(4, 0), at(1, 0))).toEqual([])
  })

  it('lays nothing when the arc would turn more than 180°', () => {
    expect(curveSegments(at(4, 0), at(2, 0), at(1, 0))).toBeNull()
  })

  it('lays a straight wall when the drag runs on along the tangent', () => {
    expect(layOut('wall', at(4, 0), at(8, 0), 0, at(1, 0))).toEqual([[at(4, 0), at(8, 0), 0]])
  })

  it('finds a wall end that nothing else meets, with the way the wall heads out of it', () => {
    const doc = docWith({ w1: [0, 0, 4, 0] })
    expect(freeEndAt(doc, 'ground', at(4.1, 0.05), 0.3)).toEqual({ at: at(4, 0), tangent: at(1, 0) })
    expect(freeEndAt(doc, 'ground', at(-0.1, 0), 0.3)).toEqual({ at: at(0, 0), tangent: at(-1, 0) })
    // Not in reach, and not on another level.
    expect(freeEndAt(doc, 'ground', at(2, 0), 0.3)).toBeNull()
    expect(freeEndAt(doc, 'upper', at(4, 0), 0.3)).toBeNull()
  })

  it('skips an end that another wall meets', () => {
    const doc = docWith({ w1: [0, 0, 4, 0], w2: [4, 0, 4, 3] })
    expect(freeEndAt(doc, 'ground', at(4, 0), 0.3)).toBeNull()
    expect(freeEndAt(doc, 'ground', at(4, 3), 0.3)).toEqual({ at: at(4, 3), tangent: at(0, 1) })
  })
})

describe('quarter-turn tolerance (1e-6°)', () => {
  it('draws a room turned within the tolerance of a quarter as the axis room', () => {
    expect(roomSegmentsTurned(at(0, 0), at(4, 3), 90 - 1e-7)).toEqual(roomSegments(at(0, 0), at(4, 3)))
    expect(roomSegmentsTurned(at(0, 0), at(4, 3), 360 - 1e-7)).toEqual(roomSegments(at(0, 0), at(4, 3)))
    expect(dragEnd(LOT24, 'room', at(0, 0), at(3.2, 1.8), false, null, 270 + 1e-7)).toEqual(at(3, 2))
  })

  it('still turns a room by a turn outside the tolerance', () => {
    expect(roomSegmentsTurned(at(0, 0), at(4, 3), 1e-5)).not.toEqual(roomSegments(at(0, 0), at(4, 3)))
  })

  it('folds a wall within the tolerance of 90° onto 0°', () => {
    const angle = ((90 - 1e-7) * Math.PI) / 180
    const doc = docWith({ w1: [0, 0, 10 * Math.cos(angle), 10 * Math.sin(angle)] })
    expect(wallTurnAt(doc, 'ground', at(0, 0))).toBe(0)
  })

  it('keeps a wall 1e-5° off 90° as a turn', () => {
    const angle = ((90 - 1e-5) * Math.PI) / 180
    const doc = docWith({ w1: [0, 0, 10 * Math.cos(angle), 10 * Math.sin(angle)] })
    expect(wallTurnAt(doc, 'ground', at(0, 0))).toBeCloseTo(90 - 1e-5, 6)
  })
})
