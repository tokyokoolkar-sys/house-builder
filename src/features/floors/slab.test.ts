// Upper-level floor slabs: their outline, the stair holes, and the closed solid they make.
import { describe, expect, it } from 'vitest'
import { signedArea } from '../../core/geometry'
import { emptyDoc } from '../../core/doc'
import { stairFootprint, stairLength } from '../../core/stairs'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { SLAB_PROUD, slabCovers, slabOutline, slabTriangles, stairHoles } from './slab'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rect = (x1: number, z1: number, x2: number, z2: number) => [at(x1, z1), at(x2, z1), at(x2, z2), at(x1, z2)]

/** half a wall, plus the hair that keeps the band off the wall face below it */
const PUSH = 0.075 + SLAB_PROUD

describe('slabOutline', () => {
  it('pushes a room out to the outer face of its walls, whichever way it winds', () => {
    const room = rect(0, 0, 4, 4)
    for (const polygon of [room, [...room].reverse()]) {
      const outline = slabOutline(polygon)
      expect(Math.abs(signedArea(outline))).toBeCloseTo((4 + 2 * PUSH) ** 2)
      expect(Math.min(...outline.map((p) => p.x))).toBeCloseTo(-PUSH)
      expect(Math.max(...outline.map((p) => p.z))).toBeCloseTo(4 + PUSH)
    }
  })

  it('keeps the hair under 3 mm', () => {
    expect(SLAB_PROUD).toBeGreaterThan(0)
    expect(SLAB_PROUD).toBeLessThan(0.003)
  })

  it('pushes an inside corner out too, and ignores repeated points', () => {
    // An L: a 4 × 4 square without its 2 × 2 corner at (2..4, 2..4), with doubled points.
    const l = [at(0, 0), at(4, 0), at(4, 0), at(4, 2), at(2, 2), at(2, 4), at(0, 4), at(0, 0)]
    const outline = slabOutline(l)
    expect(outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true)
    expect(outline).toHaveLength(6)
    expect(outline).toContainEqual({
      x: expect.closeTo(2 + PUSH),
      z: expect.closeTo(2 + PUSH),
    })
  })
})

type Point = [number, number, number]

/** The triangles of one material group (0: top face material, 1: chalk). */
function triangles({ positions, groups }: ReturnType<typeof slabTriangles>, group?: number): [Point, Point, Point][] {
  const [start, count] = group === undefined ? [0, positions.length / 3] : [groups[group].start, groups[group].count]
  const point = (i: number): Point => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
  return Array.from({ length: count / 3 }, (_, i) => [point(start + 3 * i), point(start + 3 * i + 1), point(start + 3 * i + 2)])
}

/** The y component of (b - a) × (c - a): positive for a triangle facing up. */
const up = ([a, b, c]: [Point, Point, Point]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])

/** The area of the horizontal triangles at height y that face `way`. */
const areaAt = (slab: ReturnType<typeof slabTriangles>, y: number, way: 1 | -1) =>
  triangles(slab)
    .filter((t) => t.every((p) => Math.abs(p[1] - y) < 1e-5) && up(t) * way > 0)
    .reduce((sum, t) => sum + Math.abs(up(t)) / 2, 0)

/** Positive, and equal to the enclosed volume, only for a closed solid with every face outwards. */
const volume = (slab: ReturnType<typeof slabTriangles>) =>
  triangles(slab).reduce(
    (sum, [a, b, c]) =>
      sum +
      (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6,
    0,
  )

/** The total area of the upright faces. */
const sideArea = (slab: ReturnType<typeof slabTriangles>) =>
  triangles(slab)
    .filter((t) => Math.abs(up(t)) < 1e-9)
    .reduce((sum, [a, b, c]) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      return sum + Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
    }, 0)

const TOP = 3.01
const BOTTOM = 2.8
const THICK = TOP - BOTTOM
const square = rect(0, 0, 4, 4)
const slab = (outline: Vec2[], ...holes: Vec2[][]) => slabTriangles(outline, holes, BOTTOM, TOP)

/** What every slab must satisfy: this much floor, this much ceiling, this much edge, closed. */
function expectSolid(built: ReturnType<typeof slabTriangles>, area: number, edge: number) {
  expect(areaAt(built, TOP, 1)).toBeCloseTo(area, 4)
  expect(areaAt(built, BOTTOM, -1)).toBeCloseTo(area, 4)
  expect(sideArea(built)).toBeCloseTo(edge * THICK, 4)
  expect(volume(built)).toBeCloseTo(area * THICK, 4)
}

describe('slabTriangles', () => {
  it('makes a closed solid of the outline between its two heights', () => {
    expectSolid(slab(square), 16, 16)
    expectSolid(slab([...square].reverse()), 16, 16)
  })

  it('gives the top its own material group, with UVs in metres, and the rest chalk', () => {
    const built = slab(square)
    expect(built.groups).toHaveLength(2)
    expect(triangles(built, 0).every((t) => t.every((p) => Math.abs(p[1] - TOP) < 1e-5) && up(t) > 0)).toBe(true)
    expect(triangles(built, 0).length + triangles(built, 1).length).toBe(built.positions.length / 9)
    for (let i = 0; i < built.groups[0].count; i++) {
      expect([built.uvs[i * 2], built.uvs[i * 2 + 1]]).toEqual([built.positions[i * 3], built.positions[i * 3 + 2]])
    }
  })

  it('cuts a hole that lies inside out of the top, the underside and adds its sides', () => {
    expectSolid(slab(square, rect(1, 1, 2, 3)), 16 - 2, 16 + 6)
  })

  it('cuts only the overlapping part of a hole that reaches past the edge', () => {
    // 1 × 2 of this 2 × 2 hole is on the slab: a notch, which adds twice its depth to the edge.
    expectSolid(slab(square, rect(3, 1, 5, 3)), 16 - 2, 16 + 2)
  })

  it('handles a hole edge that lies along the slab edge', () => {
    expectSolid(slab(square, rect(0, 1, 1, 3)), 16 - 2, 16 + 2)
    expectSolid(slab(square, rect(-1, 1, 0, 3)), 16, 16)
    expectSolid(slab(square, rect(0, 0, 4, 1)), 12, 14)
  })

  it('handles two holes that overlap or touch', () => {
    // Overlapping 2 × 1 holes make one 3 × 1.
    expectSolid(slab(square, rect(0.5, 1, 2.5, 2), rect(1.5, 1, 3.5, 2)), 16 - 3, 16 + 8)
    expectSolid(slab(square, rect(1, 1, 2, 2), rect(2, 1, 3, 2)), 16 - 2, 16 + 6)
  })

  it('leaves nothing under a hole that swallows the slab', () => {
    expect(slab(square, rect(-1, -1, 5, 5)).positions).toHaveLength(0)
  })

  it('ignores a hole that misses the slab', () => {
    expectSolid(slab(square, rect(6, 6, 7, 8)), 16, 16)
  })

  it('cuts a slanted, concave outline', () => {
    const dart = [at(0, 0), at(4, 0), at(2, 1), at(2, 4)]
    const whole = Math.abs(signedArea(dart))
    const edge = (nodes: Vec2[]) => nodes.reduce((s, p, i) => s + Math.hypot(nodes[(i + 1) % nodes.length].x - p.x, nodes[(i + 1) % nodes.length].z - p.z), 0)
    expectSolid(slab(dart), whole, edge(dart))
    const built = slab(dart, rect(1, -1, 3, 0.5))
    expect(areaAt(built, TOP, 1)).toBeLessThan(whole)
    expect(volume(built)).toBeCloseTo(areaAt(built, TOP, 1) * THICK, 4)
  })
})

describe('stairHoles', () => {
  const stair: Stair = {
    id: 's',
    levelId: 'ground',
    at: at(1, 1),
    dir: 0,
    width: 1,
    finish: { kind: 'wood', color: '#be9060' },
  }
  function threeStoreys(): HouseDoc {
    const doc = emptyDoc()
    doc.levels = [
      { id: 'ground', height: 2.5 },
      { id: 'l1', height: 3 },
      { id: 'l2', height: 3 },
    ]
    doc.stairs.s = stair
    return doc
  }

  it("cuts the level above a stair, with the footprint for the stair's own climb: wall height plus the slab", () => {
    const [hole] = stairHoles(threeStoreys(), 'l1')
    expect(hole).toEqual(stairFootprint(stair, 2.7))
    expect(Math.max(...hole.map((p) => p.x))).toBeCloseTo(1 + stairLength(2.7))
  })

  it("cuts neither the stair's own level nor two levels up", () => {
    expect(stairHoles(threeStoreys(), 'ground')).toEqual([])
    expect(stairHoles(threeStoreys(), 'l2')).toEqual([])
  })

  it('takes the area of the footprint out of a slab it lies under', () => {
    const outline = rect(0, 0, 8, 4)
    const [hole] = stairHoles(threeStoreys(), 'l1')
    const built = slabTriangles(outline, [hole], BOTTOM, TOP)
    expect(areaAt(built, TOP, 1)).toBeCloseTo(32 - stairLength(2.7) * 1, 4)
  })
})

describe('slabCovers (v5: is there a floor above this spot?)', () => {
  /** Ground 3 m and l1 3 m; a 4 × 4 room on l1 from walls on l1, or from tall ground walls. */
  function house(tallSides = 0): HouseDoc {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 3 })
    const corners = rect(0, 0, 4, 4)
    corners.forEach((a, i) => {
      const id = `w${i}`
      const tall = i < tallSides
      doc.walls[id] = {
        id,
        levelId: tall ? 'ground' : 'l1',
        a,
        b: corners[(i + 1) % 4],
        bulge: 0,
        finish: {
          left: { kind: 'plaster', color: 'chalk' },
          right: { kind: 'plaster', color: 'chalk' },
        },
        ...(tall ? { heightTo: 'l1' } : {}),
      }
    })
    return doc
  }

  it('covers inside the room and out to the outer wall face, not past it', () => {
    const doc = house()
    expect(slabCovers(doc, 'l1', at(2, 2))).toBe(true)
    // a wall's centre line under the room
    expect(slabCovers(doc, 'l1', at(2, 0))).toBe(true)
    expect(slabCovers(doc, 'l1', at(2, -0.07))).toBe(true)
    expect(slabCovers(doc, 'l1', at(2, -0.1))).toBe(false)
    expect(slabCovers(doc, 'l1', at(6, 2))).toBe(false)
  })

  it('never covers on the ground, which has no slab', () => {
    expect(slabCovers(house(), 'ground', at(2, 2))).toBe(false)
  })

  it('leaves out the voids of that level only', () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(1, 1, 3, 3),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(slabCovers(doc, 'l1', at(2, 2))).toBe(false)
    expect(slabCovers(doc, 'l1', at(0.5, 0.5))).toBe(true)
    doc.voids.v.levelId = 'ground'
    expect(slabCovers(doc, 'l1', at(2, 2))).toBe(true)
  })

  it('leaves out the stair holes from the level below', () => {
    const doc = house()
    const stair: Stair = {
      id: 's',
      levelId: 'ground',
      at: at(2, 0.2),
      dir: 1,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    doc.stairs.s = stair
    const [a, , c] = stairFootprint(stair, 3)
    expect(slabCovers(doc, 'l1', at((a.x + c.x) / 2, (a.z + c.z) / 2))).toBe(false)
  })

  it('counts a room closed partly by tall walls rising from below', () => {
    expect(slabCovers(house(2), 'l1', at(2, 2))).toBe(true)
    // without its two tall sides the l1 walls do not close a room
    const open = house(2)
    delete open.walls.w0
    delete open.walls.w1
    expect(slabCovers(open, 'l1', at(2, 2))).toBe(false)
  })
})
