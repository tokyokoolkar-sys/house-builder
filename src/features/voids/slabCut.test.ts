// Voids in an upper slab: the outline minus the union of stair holes and voids, as a closed solid.
import polygonClipping from 'polygon-clipping'
import { describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { isSimplePolygon } from '../../core/geometry'
import type { HouseDoc, Vec2 } from '../../core/types'
import { slabHoles, slabOutline, slabTriangles } from '../floors/slab'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rect = (x1: number, z1: number, x2: number, z2: number) => [at(x1, z1), at(x2, z1), at(x2, z2), at(x1, z2)]

const TOP = 3.01
const BOTTOM = 2.8
const THICK = TOP - BOTTOM
const square = rect(0, 0, 4, 4)

type Point = [number, number, number]
type Slab = ReturnType<typeof slabTriangles>

function triangles({ positions }: Slab): [Point, Point, Point][] {
  const point = (i: number): Point => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
  return Array.from({ length: positions.length / 9 }, (_, i) => [point(3 * i), point(3 * i + 1), point(3 * i + 2)])
}

/** The y component of (b - a) × (c - a): positive for a triangle facing up. */
const up = ([a, b, c]: [Point, Point, Point]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])

const areaAt = (slab: Slab, y: number, way: 1 | -1) =>
  triangles(slab)
    .filter((t) => t.every((p) => Math.abs(p[1] - y) < 1e-5) && up(t) * way > 0)
    .reduce((sum, t) => sum + Math.abs(up(t)) / 2, 0)

/** Positive, and equal to the enclosed volume, only for a closed solid with every face outwards. */
const volume = (slab: Slab) =>
  triangles(slab).reduce(
    (sum, [a, b, c]) =>
      sum +
      (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6,
    0,
  )

/** The total area of the upright faces. */
const sideArea = (slab: Slab) =>
  triangles(slab)
    .filter((t) => Math.abs(up(t)) < 1e-9)
    .reduce((sum, [a, b, c]) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      return sum + Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
    }, 0)

function expectSolid(holes: Vec2[][], area: number, edge: number) {
  const built = slabTriangles(square, holes, BOTTOM, TOP)
  expect(areaAt(built, TOP, 1)).toBeCloseTo(area, 4)
  expect(areaAt(built, BOTTOM, -1)).toBeCloseTo(area, 4)
  expect(sideArea(built)).toBeCloseTo(edge * THICK, 4)
  expect(volume(built)).toBeCloseTo(area * THICK, 4)
}

describe('slabTriangles with voids', () => {
  it('cuts a concave void, with the edge band all round the inside of the hole', () => {
    // An L of area 3 and perimeter 8.
    const l = [at(1, 1), at(3, 1), at(3, 2), at(2, 2), at(2, 3), at(1, 3)]
    expectSolid([l], 16 - 3, 16 + 8)
    // A U: a 2 × 2 square without a 1 × 1.5 bite.
    const u = [at(1, 1), at(3, 1), at(3, 3), at(2.5, 3), at(2.5, 1.5), at(1.5, 1.5), at(1.5, 3), at(1, 3)]
    expectSolid([u], 16 - 2.5, 16 + 11)
  })

  it('takes the union of a void and a stair hole that cross, not both areas', () => {
    expectSolid([rect(1, 1.5, 3, 2.5), rect(1.5, 1, 2.5, 3)], 16 - 3, 16 + 8)
  })

  it('splits into two closed pieces when a void runs right across', () => {
    expectSolid([rect(1.5, -1, 2.5, 5)], 12, 22)
  })

  it('stays closed when two holes touch at one corner', () => {
    expectSolid([rect(1, 1, 2, 2), rect(2, 2, 3, 3)], 14, 16 + 8)
  })

  it('stays closed when a hole touches the outline at one point', () => {
    expectSolid([[at(0, 2), at(1, 1), at(2, 2), at(1, 3)]], 14, 16 + 4 * Math.SQRT2)
  })

  it('keeps the floor left standing inside a ring of holes', () => {
    const ring = [rect(1, 1, 3, 1.5), rect(1, 2.5, 3, 3), rect(1, 1, 1.5, 3), rect(2.5, 1, 3, 3)]
    // 16 less a 2 × 2 frame around a 1 × 1 island.
    expectSolid(ring, 16 - 3, 16 + 8 + 4)
  })

  it('matches a cell count for many overlapping, touching and overhanging grid holes', () => {
    // A seeded generator, so a failure repeats.
    let seed = 7
    const next = (n: number) => {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    for (let round = 0; round < 300; round++) {
      const boxes = Array.from({ length: 1 + next(4) }, () => {
        const [x, z] = [next(10) - 1, next(10) - 1]
        return [x / 2, z / 2, (x + 1 + next(5)) / 2, (z + 1 + next(5)) / 2] as const
      })
      let cells = 0
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          const [x, z] = [i / 2 + 0.25, j / 2 + 0.25]
          if (!boxes.some(([x1, z1, x2, z2]) => x > x1 && x < x2 && z > z1 && z < z2)) cells++
        }
      }
      const built = slabTriangles(square, boxes.map((b) => rect(...b)), BOTTOM, TOP)
      const label = `round ${round}: ${JSON.stringify(boxes)}`
      expect(areaAt(built, TOP, 1), label).toBeCloseTo(cells / 4, 4)
      expect(volume(built), label).toBeCloseTo((cells / 4) * THICK, 4)
    }
  })
})

// polygon-clipping gives up ("Unable to complete output ring") on some shapes whose edge passes
// exactly through another's corner. The 45° lines of a snapped void do that to a slab's corners.
// Areas from Shapely (outline less the union of the holes), the slab reaching its walls' faces exactly (v43 J3).
describe('slabTriangles with edges through a corner', () => {
  const room = slabOutline(rect(0, 0, 5, 4))

  it.each([
    ['a triangle with a 45° edge through the corner', 19.2196875, [[at(-0.5, -0.5), at(2, 2), at(-0.5, 2)]]],
    ['a four-point void ending on that line', 20.0329297, [[at(-1, -1), at(4.5, 3), at(2.5, 2), at(0, 0)]]],
    [
      'two voids, one beside the diagonal',
      19.9792318,
      [[at(0.5, 5), at(1, 3.5), at(1, 4)], [at(-1, -1), at(4.5, 3), at(2.5, 2), at(0, 0)]],
    ],
    [
      'four voids that meet each other',
      11.0358493,
      [
        [at(5, 3), at(1.5, 1), at(-1, 4), at(-1, -1)],
        [at(3, 3.5), at(1.5, 1.5), at(5, 0.5), at(5, 2)],
        [at(4.5, 3.5), at(4.5, 3), at(-1, 5), at(4.5, 4)],
        [at(1.5, 1), at(0, 0), at(-1, -1)],
      ],
    ],
  ])('still cuts %s', (_name, area, holes) => {
    const built = slabTriangles(room, holes, BOTTOM, TOP)
    // The slab is built on whole millimetres or finer, so areas agree to a few cm².
    expect(areaAt(built, TOP, 1)).toBeCloseTo(area, 2)
    expect(volume(built)).toBeCloseTo(areaAt(built, TOP, 1) * THICK, 4)
  })

  it('keeps the corners it was given where they were, off the clipper’s millimetre grid (v43 J3)', () => {
    // A square turned 33°, its corners nowhere near whole millimetres, with a hole: every corner of the outline and
    // the hole is drawn exactly where it was, so a side along a wall's face stays in that face.
    const turn = (x: number, z: number) => at(x * Math.cos(0.576) - z * Math.sin(0.576) + 0.0003, x * Math.sin(0.576) + z * Math.cos(0.576) - 0.0004)
    const outline = [turn(0, 0), turn(4, 0), turn(4, 4), turn(0, 4)]
    const hole = [turn(1, 1), turn(2, 1), turn(2, 2), turn(1, 2)]
    const built = slabTriangles(outline, [hole], BOTTOM, TOP)
    const drawn = triangles(built).flat()
    for (const p of [...outline, ...hole]) {
      expect(drawn.some((q) => Math.abs(q[0] - p.x) < 1e-6 && Math.abs(q[2] - p.z) < 1e-6)).toBe(true)
    }
    expect(areaAt(built, TOP, 1)).toBeCloseTo(15, 4)
  })

  it('fills round a hole that touches another piece of the cut at a point inside its edge (v43 J3)', () => {
    // The second hole's corner (2, 1) lies on the first's edge x + z = 3, which the cut leaves as the outline's edge.
    // Area from Shapely.
    const holes = [
      [at(1, 0.5), at(1.5, 1.5), at(3.5, -0.5)],
      [at(4.5, 4), at(5, 4), at(2, 1)],
      [at(1.5, 4.5), at(1.5, 0.5), at(0, -0.5)],
    ]
    const built = slabTriangles(room, holes, BOTTOM, TOP)
    expect(areaAt(built, TOP, 1)).toBeCloseTo(16.6746875, 4)
    expect(volume(built)).toBeCloseTo(16.6746875 * THICK, 4)
  })

  it('never gives up on thousands of diagonal voids drawn on the half-metre grid', () => {
    const gaveUp = vi.spyOn(console, 'error')
    let seed = 11
    const next = (n: number) => {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    const drawn = (): Vec2[] => {
      for (;;) {
        const nodes = Array.from({ length: 3 + next(4) }, () => at(next(13) / 2 - 1, next(13) / 2 - 1))
        if (isSimplePolygon(nodes)) return nodes
      }
    }
    for (let round = 0; round < 5000; round++) {
      const holes = Array.from({ length: 1 + next(4) }, drawn)
      const built = slabTriangles(room, holes, BOTTOM, TOP)
      expect(volume(built), `round ${round}: ${JSON.stringify(holes)}`).toBeCloseTo(areaAt(built, TOP, 1) * THICK, 3)
    }
    expect(gaveUp).not.toHaveBeenCalled()
    gaveUp.mockRestore()
  }, 30000)
})

describe('slabTriangles when the clipper fails every way', () => {
  it('leaves the slab uncut and closed, and says so, instead of throwing', () => {
    const clipper = vi.spyOn(polygonClipping, 'difference').mockImplementation(() => {
      throw new Error('Unable to complete output ring')
    })
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const outline of [square, [...square].reverse()]) {
      const built = slabTriangles(outline, [rect(1, 1, 2, 2)], BOTTOM, TOP)
      expect(areaAt(built, TOP, 1)).toBeCloseTo(16, 4)
      expect(volume(built)).toBeCloseTo(16 * THICK, 4)
    }
    expect(said).toHaveBeenCalledTimes(2)
    clipper.mockRestore()
    said.mockRestore()
  })
})

describe('slabHoles', () => {
  function house(): HouseDoc {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 3 }, { id: 'l2', height: 3 })
    doc.stairs.s = {
      id: 's',
      levelId: 'ground',
      at: at(0, 0),
      dir: 0,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(1, 1, 3, 3),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    return doc
  }

  it("is the level's stair holes together with its own voids", () => {
    const holes = slabHoles(house(), 'l1')
    expect(holes).toHaveLength(2)
    expect(holes).toContainEqual(rect(1, 1, 3, 3))
    expect(slabHoles(house(), 'l2')).toEqual([])
  })

  it('is empty on the ground, which has no slab', () => {
    const doc = house()
    doc.voids.v.levelId = 'ground'
    expect(slabHoles(doc, 'ground')).toEqual([])
  })
})
