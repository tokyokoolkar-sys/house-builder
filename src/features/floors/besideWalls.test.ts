// v43 (SPEC v43 J3): a slab's side gives way above the level's floor to the faces of the walls standing there, and a
// wall's rest gives way to the slab under it.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { HouseDoc, Vec2 } from '../../core/types'
import { addWall, at, house, rect } from '../voids/testDocs'
import { coveredRests, floorWallBodies } from './besideWalls'
import { levelSlabOutlines } from './fit'
import { slabTriangles } from './slab'

const BOTTOM = -0.2
const TOP = 0.01

type Point = [number, number, number]
function triangles({ positions }: ReturnType<typeof slabTriangles>): Point[][] {
  const point = (i: number): Point => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
  return Array.from({ length: positions.length / 9 }, (_, i) => [point(3 * i), point(3 * i + 1), point(3 * i + 2)])
}

/** The upright triangles with a corner above the level's floor, as [min, max] of x and z. */
function above(slab: ReturnType<typeof slabTriangles>): { x: [number, number]; z: [number, number] }[] {
  return triangles(slab)
    .filter((t) => new Set(t.map((p) => p[1].toFixed(6))).size > 1 && t.some((p) => p[1] > 1e-9))
    .map((t) => ({
      x: [Math.min(...t.map((p) => p[0])), Math.max(...t.map((p) => p[0]))],
      z: [Math.min(...t.map((p) => p[2])), Math.max(...t.map((p) => p[2]))],
    }))
}

/** The area of the upright faces above the level's floor lying on the line x = `x`. */
const areaOnX = (slab: ReturnType<typeof slabTriangles>, x: number) =>
  triangles(slab)
    .filter((t) => t.every((p) => Math.abs(p[0] - x) < 1e-6) && t.some((p) => p[1] > 1e-9))
    .reduce((sum, [a, b, c]) => sum + Math.abs((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / 2, 0)

/** A wall's body on the plan along x = 4, 15 cm deep, from x = `from` to `to`. */
const along = (from: number, to = from + 0.15): Vec2[] => [at(from, -0.1), at(to, -0.1), at(to, 4.1), at(from, 4.1)]
/** the whole of one side: from the underside to the top */
const WHOLE = 4 * (TOP - BOTTOM)

describe('slabTriangles beside wall bodies', () => {
  const square = rect(0, 0, 4, 4)

  it('leaves the side out above the floor where a body lies along it, and keeps it below', () => {
    const slab = slabTriangles(square, [], BOTTOM, TOP, [along(3.85, 4)])
    expect(areaOnX(slab, 4)).toBeCloseTo(0, 6)
    expect(areaOnX(slab, 0)).toBeCloseTo(WHOLE, 6)
    // Below the floor the side is whole.
    const below = triangles(slab).filter((t) => t.every((p) => Math.abs(p[0] - 4) < 1e-6 && p[1] <= 1e-9))
    expect(below.reduce((sum, [a, b, c]) => sum + Math.abs((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / 2, 0)).toBeCloseTo(4 * 0.2, 6)
  })

  it('counts a face up to a millimetre off the side, and no farther', () => {
    // The side inside the body, 0.8 mm outside its face, 0.8 mm short of it beyond: all in it.
    for (const body of [along(3.85, 4.0008), along(3.85, 3.9992), along(4.0008)]) {
      expect(areaOnX(slabTriangles(square, [], BOTTOM, TOP, [body]), 4)).toBeCloseTo(0, 6)
    }
    // 2 mm off on either side: drawn.
    for (const body of [along(3.85, 3.998), along(4.002)]) {
      expect(areaOnX(slabTriangles(square, [], BOTTOM, TOP, [body]), 4)).toBeCloseTo(WHOLE, 6)
    }
  })

  it('leaves out only the stretch a body covers, ending exactly where the body does', () => {
    // A wall ending on the slab's edge z = 4, its body from x = 1 to 2: the edge's strip goes there only.
    const slab = slabTriangles(square, [], BOTTOM, TOP, [[at(1, 3), at(2, 3), at(2, 4), at(1, 4)]])
    const onEdge = above(slab).filter((t) => Math.abs(t.z[0] - 4) < 1e-6 && Math.abs(t.z[1] - 4) < 1e-6)
    const xs = onEdge.map((t) => t.x)
    expect(Math.min(...xs.map(([x]) => x))).toBeCloseTo(0, 9)
    expect(Math.max(...xs.map(([, x]) => x))).toBeCloseTo(4, 9)
    for (const [x0, x1] of xs) expect(x1 <= 1 + 1e-9 || x0 >= 2 - 1e-9).toBe(true)
    expect(xs.some(([, x1]) => Math.abs(x1 - 1) < 1e-9)).toBe(true)
    expect(xs.some(([x0]) => Math.abs(x0 - 2) < 1e-9)).toBe(true)
  })

  it('leaves out the whole side of a pad standing on the floor', () => {
    const slab = slabTriangles(square, [], 0, 0.02, [along(3.85, 4)])
    expect(areaOnX(slab, 4)).toBeCloseTo(0, 6)
    expect(areaOnX(slab, 0)).toBeCloseTo(4 * 0.02, 6)
  })

  it('draws the sides as before with no bodies', () => {
    expect(slabTriangles(square, [], BOTTOM, TOP, []).positions).toEqual(slabTriangles(square, [], BOTTOM, TOP).positions)
  })
})

describe('the walls standing on a level’s floor', () => {
  const slabOf = (doc: HouseDoc) => slabTriangles(levelSlabOutlines(doc, 'l1')[0], [], BOTTOM, TOP, floorWallBodies(doc, 'l1'))

  it('cover every side of a room’s slab above the floor, corners included', () => {
    expect(above(slabOf(house()))).toEqual([])
  })

  it('leave the floor’s edge under a door', () => {
    const doc = house()
    // l1-1 runs from (3, -2) to (3, 2): a door in its middle opens 0.9 m of its outer face from the floor up.
    doc.openings.d = { id: 'd', wallId: 'l1-1', offset: 2, flip: false, frame: { kind: 'painted', color: '#f6f1e7' }, leaf: { kind: 'wood', color: '#b98a5e' }, ...structuredClone(OPENING_PRESETS.door) }
    const left = above(slabOf(doc))
    expect(left.length).toBeGreaterThan(0)
    for (const t of left) {
      expect(t.x[0]).toBeCloseTo(3.075, 6)
      expect(t.z[0]).toBeGreaterThanOrEqual(-0.45 - 1e-6)
      expect(t.z[1]).toBeLessThanOrEqual(0.45 + 1e-6)
    }
  })

  it('leave out a hidden wall, and a wall standing on a platform', () => {
    const hidden = house()
    hidden.walls['l1-1'].hidden = true
    expect(above(slabOf(hidden)).every((t) => Math.abs(t.x[0] - 3.075) < 1e-6)).toBe(true)
    expect(above(slabOf(hidden)).length).toBeGreaterThan(0)
    const raised = house()
    raised.walls['l1-1'].base = 0.45
    expect(above(slabOf(raised)).every((t) => Math.abs(t.x[0] - 3.075) < 1e-6)).toBe(true)
  })

  it('are none on the ground, which has no slab', () => {
    expect(floorWallBodies(house(), 'ground')).toEqual([])
  })
})

describe('a wall’s rest', () => {
  it('gives way where the level’s slabs cover its footprint', () => {
    expect([...coveredRests(house())].sort()).toEqual(['l1-0', 'l1-1', 'l1-2', 'l1-3'])
  })

  it('stays under a wall standing past the slabs, even in part', () => {
    const doc = house()
    addWall(doc, 'out', 'l1', at(4, 0), at(6, 0))
    addWall(doc, 'part', 'l1', at(2, 1), at(4, 1))
    const covered = coveredRests(doc)
    expect(covered.has('out')).toBe(false)
    expect(covered.has('part')).toBe(false)
  })

  it('gives way on a terrace drawn flat on the level', () => {
    const doc = house()
    addWall(doc, 'out', 'l1', at(4, 0), at(6, 0))
    doc.floors.t = { id: 't', levelId: 'l1', nodes: rect(3, -1, 7, 1), height: 0, finish: { kind: 'stone', color: 'sand' } } as never
    expect(coveredRests(doc).has('out')).toBe(true)
  })

  it('stays where a void opens the slab under the wall', () => {
    const doc = house()
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-1, -2.5, 1, -1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    expect(coveredRests(doc).has('l1-0')).toBe(false)
  })
})
