import { afterEach, describe, expect, it } from 'vitest'
import { WALL_GRID_STEP } from '../../core/constants'
import { useUI } from '../../core/ui'
import { LOT_HALF } from '../../core/constants'
import { dragEnd, ghostLabel, roomSegments, sizedDrag, snapPoint, wallSegments, type Catch } from './drawing'
import { at, wall } from './testDocs'
import { wallLeftNormal } from './wallMath'

describe('snapPoint', () => {
  it('rounds to the 1 m grid', () => {
    expect(snapPoint(at(1.4, -2.6))).toEqual(at(1, -3))
  })

  it('stays on the lot', () => {
    expect(snapPoint(at(40, -13.2))).toEqual(at(12, -12))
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
    expect(dragEnd('wall', at(0, 0), at(px, pz))).toEqual(at(x, z))
  })

  it('judges the direction on the raw pointer, before snapping', () => {
    expect(dragEnd('wall', at(0, 0), at(1.4, 1.45))).toEqual(at(1, 1))
  })

  it("takes the ray's grid point nearest the pointer's projection", () => {
    // (4, 1.9) projects to 2.95 diagonal steps.
    expect(dragEnd('wall', at(1, 1), at(5, 2.9))).toEqual(at(4, 4))
  })

  it('ends on the nearest grid point, at any angle, with Shift', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), true)).toEqual(at(3, 2))
    expect(dragEnd('wall', at(0, 0), at(30, 2.2), true)).toEqual(at(12, 2))
  })

  it('lets a room corner move on both axes', () => {
    expect(dragEnd('room', at(0, 0), at(3.2, 1.8))).toEqual(at(3, 2))
  })

  it('clamps a release outside the lot', () => {
    expect(dragEnd('wall', at(0, 0), at(30, 2))).toEqual(at(12, 0))
  })

  it('stops a ray that leaves the lot at its last grid point inside, still on the ray', () => {
    expect(dragEnd('wall', at(9, 4), at(20, 15))).toEqual(at(12, 7))
    expect(dragEnd('wall', at(-3, -10), at(-9, -16))).toEqual(at(-5, -12))
  })

  it('goes nowhere for a pointer back at the start', () => {
    expect(dragEnd('wall', at(2, 2), at(2.2, 2.1))).toEqual(at(2, 2))
    expect(dragEnd('wall', at(2, 2), at(2, 2))).toEqual(at(2, 2))
  })

  it('cannot leave the lot from its corner', () => {
    expect(dragEnd('wall', at(12, 12), at(15, 15))).toEqual(at(12, 12))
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
    expect(snapPoint(at(1.3, -2.6))).toEqual(at(1.5, -2.5))
    useUI.getState().setGridSizes({ wall: 0.25 })
    expect(snapPoint(at(1.3, -2.6))).toEqual(at(1.25, -2.5))
  })

  it('steps along a ray by the size, and still stops on the lot', () => {
    useUI.getState().setGridSizes({ wall: 0.5 })
    expect(dragEnd('wall', at(0, 0), at(3.2, 0.9))).toEqual(at(3, 0))
    expect(dragEnd('wall', at(0, 0), at(1.8, 1.65))).toEqual(at(1.5, 1.5))
    expect(dragEnd('wall', at(11, 0), at(14, 0))).toEqual(at(12, 0))
    expect(dragEnd('room', at(0, 0), at(3.3, 1.8))).toEqual(at(3.5, 2))
  })
})
describe('a wall end with an object caught (SPEC v11 rule 1)', () => {
  const exact = (x: number, z: number): Catch => ({ at: at(x, z), exact: true })
  const line = (x: number, z: number): Catch => ({ at: at(x, z), exact: false })

  it('goes exactly to a point or crossing caught, even off the 45-degree ray', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), false, exact(3.4, 1.6))).toEqual(at(3.4, 1.6))
  })

  it('keeps the 45-degree ray for a catch on a single line', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), false, line(3.4, 1.6))).toEqual(at(3, 3))
  })

  it('keeps the 45-degree ray with no catch', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), false, null)).toEqual(at(3, 3))
  })

  it('takes the catch with Shift, on a line too, as a room does', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), true, exact(3.4, 1.6))).toEqual(at(3.4, 1.6))
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), true, line(3.4, 1.6))).toEqual(at(3.4, 1.6))
    expect(dragEnd('room', at(0, 0), at(3.2, 1.8), false, line(3.4, 1.6))).toEqual(at(3.4, 1.6))
  })

  it('falls back to the grid for Shift or a room with no catch', () => {
    expect(dragEnd('wall', at(0, 0), at(3.2, 1.8), true, null)).toEqual(at(3, 2))
    expect(dragEnd('room', at(0, 0), at(3.2, 1.8), false, null)).toEqual(at(3, 2))
  })
})

describe('sizedDrag', () => {
  it('takes a wall to the typed length along the drag', () => {
    const drag = sizedDrag('wall', { start: { x: 0, z: 0 }, end: { x: 0, z: -3 } }, { a: 4.2 })
    expect(drag.start).toEqual({ x: 0, z: 0 })
    expect(drag.end.x).toBeCloseTo(0, 12)
    expect(drag.end.z).toBeCloseTo(-4.2, 12)
  })

  it('takes a room to a by b, and a plain size to a square, towards the pointer', () => {
    expect(sizedDrag('room', { start: { x: 0, z: 0 }, end: { x: 2, z: 2 } }, { a: 4, b: 3 }).end).toEqual({ x: 4, z: 3 })
    expect(sizedDrag('room', { start: { x: 0, z: 0 }, end: { x: 2, z: 2 } }, { a: 5 }).end).toEqual({ x: 5, z: 5 })
    expect(sizedDrag('room', { start: { x: 0, z: 0 }, end: { x: -2, z: -1 } }, { a: 4, b: 3 }).end).toEqual({ x: -4, z: -3 })
  })

  it('stands without a size, and clamps to the lot', () => {
    const drag = { start: { x: 0, z: 0 }, end: { x: 0, z: -3 } }
    expect(sizedDrag('wall', drag, null)).toBe(drag)
    expect(sizedDrag('wall', { start: { x: 10, z: 0 }, end: { x: 11, z: 0 } }, { a: 9 }).end.x).toBeLessThanOrEqual(12)
  })
})

describe('sized drags at the lot edge', () => {
  it('shortens a 30 degree wall to the lot edge along its own direction, never bending it', () => {
    const angle = Math.PI / 6
    const drag = sizedDrag('wall', { start: { x: 0, z: 0 }, end: { x: 3 * Math.cos(angle), z: 3 * Math.sin(angle) } }, { a: 999 })
    expect(Math.max(Math.abs(drag.end.x), Math.abs(drag.end.z))).toBeCloseTo(LOT_HALF, 9)
    expect(Math.atan2(drag.end.z, drag.end.x)).toBeCloseTo(angle, 9)
  })
})

describe('room label', () => {
  it('rounds an off-grid side like the other labels', () => {
    expect(ghostLabel('room', { x: 0, z: 0 }, { x: 4.199999999999999, z: 3 })).toBe('4.2 × 3 m')
  })
})
