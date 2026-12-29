// v43 (SPEC v43 J3): a slab's side gives way above the level's floor to the faces of the walls standing there, and a
// wall's rest gives way to the slab under it.
import polygonClipping from 'polygon-clipping'
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2 } from '../../core/types'
import { roomsFor } from '../walls/useRooms'
import { addWall, at, house, rect } from '../voids/testDocs'
import { besideStretches, coveredRests, floorWallBodies, throughWallBodies, wallRests } from './besideWalls'
import { levelSlabOutlines, roomSlabCuts } from './fit'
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

  it('with walls drawn through it, leaves the side out under the floor where one lies along it, and keeps it above', () => {
    const slab = slabTriangles(square, [], BOTTOM, TOP, [], [along(3.85, 4)])
    const onFour = (low: boolean) =>
      triangles(slab)
        .filter((t) => t.every((p) => Math.abs(p[0] - 4) < 1e-6 && (low ? p[1] <= 1e-9 : p[1] >= -1e-9)))
        .reduce((sum, [a, b, c]) => sum + Math.abs((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / 2, 0)
    expect(onFour(true)).toBeCloseTo(0, 6)
    expect(onFour(false)).toBeCloseTo(4 * TOP, 6)
    expect(slab.open).toBe(true)
    // Both together: nothing of that side is left.
    expect(areaOnX(slabTriangles(square, [], BOTTOM, TOP, [along(3.85, 4)], [along(3.85, 4)]), 4)).toBeCloseTo(0, 6)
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

  it('take in a wall of the level below rising past the floor beside the slab, as under it', () => {
    // The ground's east wall goes on north from the room's corner and rises through l1: the last 7.5 cm of l1's slab
    // side along x = 3.075 lie in its outer face, above the floor as under it.
    const doc = addWall(house(), 'tall', 'ground', at(3, 2), at(3, 6))
    doc.walls.tall.heightTo = 'l1'
    const left = above(slabOf(doc)).filter((t) => Math.abs(t.x[0] - 3.075) < 1e-6 && Math.abs(t.x[1] - 3.075) < 1e-6)
    expect(left.every((t) => t.z[1] <= 2 + 1e-6)).toBe(true)
    // A hidden one draws nothing there, so the side stays.
    const hidden = addWall(house(), 'tall', 'ground', at(3, 2), at(3, 6))
    hidden.walls.tall.heightTo = 'l1'
    hidden.walls.tall.hidden = true
    expect(above(slabOf(hidden)).some((t) => Math.abs(t.x[0] - 3.075) < 1e-6 && t.z[1] > 2 + 1e-3)).toBe(true)
  })

  it('are the ground’s walls too, for the platforms there', () => {
    expect(floorWallBodies(house(), 'ground').length).toBeGreaterThanOrEqual(4)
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

  it('gives way inside a wall rising through the level, which the slab stops in, but keeps the corner it fills', () => {
    const doc = house()
    // The ground's east wall rises through l1; l1's own walls run into it at their ends. The slab stops 2 mm inside
    // the tall wall's inner face (x = 2.927); past that, at the corner, only the upper wall's rest fills the strip.
    delete doc.walls['l1-1']
    doc.walls['ground-1'].heightTo = 'l1'
    for (const id of ['l1-0', 'l1-2']) {
      const left = wallRests(doc).get(id)!
      expect(left.length).toBeGreaterThan(0)
      const xs = left.flat(2).map((p) => p.x)
      expect(Math.min(...xs)).toBeCloseTo(2.927, 6)
      expect(Math.max(...xs)).toBeCloseTo(3.075, 6)
    }
  })

  it('keeps only the stretch of a rest past the slab, cut exactly at the slab’s edge', () => {
    const doc = house()
    addWall(doc, 'part', 'l1', at(2, 1), at(4, 1))
    const left = wallRests(doc).get('part')!
    const xs = left.flat(2).map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(3.075, 6)
    expect(Math.max(...xs)).toBeCloseTo(4.075, 6)
    const zs = left.flat(2).map((p) => p.z)
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([expect.closeTo(0.925, 6), expect.closeTo(1.075, 6)])
    // A wall standing on none of the slabs keeps its whole rest.
    addWall(doc, 'out', 'l1', at(5, 0), at(7, 0))
    expect(wallRests(doc).has('out')).toBe(false)
  })

  it('gives way on a split level to the lower walls still standing at its height (throughWallBodies)', () => {
    const doc = house()
    // l1 at 1.5 m: the ground's 3 m walls pass through its slab (1.3 to 1.5).
    doc.levels[1] = { ...doc.levels[1], base: 1.5 }
    expect(throughWallBodies(doc, 'l1').length).toBeGreaterThanOrEqual(4)
    addWall(doc, 'part', 'l1', at(2, 1), at(4, 1))
    // Its stretch past the room's east wall (x 3.075 to 4.075) is the only part left: over the ground wall it is filled.
    const xs = wallRests(doc).get('part')!.flat(2).map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(3.075, 6)
    // On an ordinary level the walls below stop under the slab.
    expect(throughWallBodies(house(), 'l1')).toEqual([])
  })

  it('keeps every corner of a wall bent only a little, however blunt', () => {
    const doc = house()
    Object.assign(addWall(doc, 'bent', 'l1', at(2, 1), at(6, 1)).walls.bent, { bulge: 0.004 })
    const [[outline]] = wallRests(doc).get('bent')!
    // Its corners stand 0.3 m apart at most, many of them a hundredth of a millimetre off the line past them.
    const steps = outline.map((p, i) => Math.hypot(outline[(i + 1) % outline.length].x - p.x, outline[(i + 1) % outline.length].z - p.z))
    expect(Math.max(...steps)).toBeLessThan(0.3)
  })

  it('leaves no hair in front of the slab’s edge along a wall a little askew', () => {
    // A house of the review of v56: a hair 3 m long and a thousandth of a millimetre wide was left, 0.2 m high.
    const doc = house()
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'up', height: 2.8, base: 3.4 }]
    doc.walls = {}
    const lines = { n1: [-3.84, -0.55, -0.99, -0.51], w: [-3.84, -0.55, -3.85, 2.115, -0.0236], askew: [-3.85, 2.115, -0.91, 2.132], n2: [-0.99, -0.51, 1.82, -0.53], s2: [-0.91, 2.132, 1.87, 2.26, 0.0134], e: [1.82, -0.53, 1.87, 2.26] }
    for (const [id, [ax, az, bx, bz, offset]] of Object.entries(lines)) Object.assign(addWall(doc, id, 'up', at(ax, az), at(bx, bz)).walls[id], offset ? { offset } : {})
    const left = wallRests(doc).get('askew')!
    // What is left is the corner past the slab, some millimetres across, and none of it along the wall.
    const xs = left.flatMap(([outline]) => outline.map(({ x }) => x))
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.01)
  })

  it('leaves a glass room and its neighbour sharing no strip of slab, whichever comes first', () => {
    for (const glassAt of [at(-1.5, 0), at(1.5, 0)]) {
      const doc = addWall(house(), 'mid', 'l1', at(0, -2), at(0, 2))
      doc.rooms.g = { id: 'g', levelId: 'l1', at: glassAt, floor: { kind: 'glass', color: 'clear' }, ceiling: { kind: 'paint', color: 'white' } } as never
      const rooms = roomsFor(doc, 'l1')
      expect(rooms).toHaveLength(2)
      const outlines = rooms.map((room, i) => ({ polygon: room.polygon, slab: levelSlabOutlines(doc, 'l1')[i] }))
      const ring = (points: readonly Vec2[]) => [points.map((p) => [p.x, p.z] as [number, number])]
      const [one, other] = outlines.map((own, i) => polygonClipping.difference(ring(own.slab), ...roomSlabCuts(outlines, i).map(ring)))
      const area = (shape: [number, number][][][]) => shape.reduce((sum, [outer, ...holes]) => sum + [outer, ...holes].reduce((s, r, k) => s + (k ? -1 : 1) * Math.abs(r.reduce((a, [x, z], j) => a + x * r[(j + 1) % r.length][1] - r[(j + 1) % r.length][0] * z, 0) / 2), 0), 0)
      expect(area(polygonClipping.intersection(one, other))).toBeLessThan(1e-9)
      // Between them they still cover the whole, nothing lost at the shared wall, and the glass's 2 mm past the outer faces
      // of its half: its end (4.154 m with the corners) and its two sides (to the shared wall's far face and 2 mm on).
      expect(area(polygonClipping.union(one, other))).toBeCloseTo(6.15 * 4.15 + 0.002 * (4.154 + 2 * 3.152), 6)
    }
  })

  it('stays whole over a glass room, whose slab stands 2 mm past the walls’ faces so the rest never lies in its side', () => {
    const doc = house()
    doc.rooms.g = { id: 'g', levelId: 'l1', at: at(0, 0), floor: { kind: 'glass', color: 'clear' }, ceiling: { kind: 'paint', color: 'white' } } as never
    expect(coveredRests(doc).size).toBe(0)
    const [slab] = levelSlabOutlines(doc, 'l1')
    expect(Math.max(...slab.map((p) => p.x))).toBeCloseTo(3.077, 6)
    expect(Math.max(...levelSlabOutlines(house(), 'l1')[0].map((p) => p.x))).toBeCloseTo(3.075, 6)
  })

  it('is not filled by a glass floor (glass joins only glass)', () => {
    const doc = house()
    addWall(doc, 'out', 'l1', at(4, 0), at(6, 0))
    doc.floors.t = { id: 't', levelId: 'l1', nodes: rect(3, -1, 7, 1), height: 0, finish: { kind: 'glass', color: 'clear' } } as never
    expect(coveredRests(doc).has('out')).toBe(false)
  })

  it('stays where a void opens the slab under the wall', () => {
    const doc = house()
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-1, -2.5, 1, -1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    expect(coveredRests(doc).has('l1-0')).toBe(false)
  })

  it('stays over a void narrower than the spacing of the points it is tested at, and only there', () => {
    // 5 cm across the strip under the wall at z = -2, between two of the points a quarter metre apart along it.
    const doc = house()
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-0.3, -2.5, -0.25, -1), railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
    const left = wallRests(doc).get('l1-0')!
    expect(left.length).toBeGreaterThan(0)
    const xs = left.flatMap((polygon) => polygon[0].map((p) => p.x))
    expect(Math.min(...xs)).toBeCloseTo(-0.3, 6)
    expect(Math.max(...xs)).toBeCloseTo(-0.25, 6)
  })
})

describe('a platform beside a wall', () => {
  it('leaves out its side along the wall’s face, and keeps the rest', async () => {
    const { platformSides } = await import('./platformGeometry')
    const nodes = rect(0, 0, 4, 4)
    const sides = platformSides(nodes, 0.45, 0, false, [[at(3.85, -0.1), at(4, -0.1), at(4, 2), at(3.85, 2)]])
    const xs: number[][] = []
    for (let i = 0; i < sides.positions.length; i += 12) xs.push([sides.positions[i], sides.positions[i + 2], sides.positions[i + 3], sides.positions[i + 5]])
    // On x = 4 only the stretch from z = 2 to 4 is drawn.
    const onEdge = xs.filter(([x0, , x1]) => Math.abs(x0 - 4) < 1e-6 && Math.abs(x1 - 4) < 1e-6)
    expect(onEdge.map(([, z0, , z1]) => [Math.min(z0, z1), Math.max(z0, z1)])).toEqual([[expect.closeTo(2, 6), expect.closeTo(4, 6)]])
    expect(xs).toHaveLength(4)
    expect(platformSides(nodes, 0.45).positions.length).toBe(4 * 12)
  })
})

describe('solid railings standing on the floor', () => {
  const terrace = () => {
    const doc = house()
    doc.floors.t = { id: 't', levelId: 'l1', nodes: rect(3, -1, 7, 1), height: 0, finish: { kind: 'stone', color: 'sand' } } as never
    doc.railings.r = { id: 'r', levelId: 'l1', nodes: [at(7, -1), at(7, 1)], kind: 'solid', height: 1, finish: { kind: 'paint', color: 'white' } } as never
    return doc
  }

  it('are what the floor’s side gives way to along its edge, flush with it', () => {
    const stretches = besideStretches(floorWallBodies(terrace(), 'l1'), at(7, -1), at(7, 1))
    expect(stretches).toEqual([[expect.closeTo(0, 6), expect.closeTo(1, 6)]])
  })

  it('leave out bars, glass, a railing on a platform and a hidden one', () => {
    const along = (doc: ReturnType<typeof terrace>) => besideStretches(floorWallBodies(doc, 'l1'), at(7, -1), at(7, 1))
    for (const change of [
      (doc: ReturnType<typeof terrace>) => void (doc.railings.r.kind = 'bars'),
      (doc: ReturnType<typeof terrace>) => void (doc.railings.r.kind = 'glass'),
      (doc: ReturnType<typeof terrace>) => void (doc.railings.r.base = 0.45),
      (doc: ReturnType<typeof terrace>) => void (doc.railings.r.hidden = true),
    ]) {
      const doc = terrace()
      change(doc)
      expect(along(doc)).toEqual([])
    }
  })
})

describe('rests on a terrace (a flat roof of the level below)', () => {
  const onTerrace = (extra: Record<string, unknown>) => {
    const doc = house()
    const nodes = rect(3, -2, 7, 2)
    doc.roofs.t = {
      id: 't',
      levelId: 'ground',
      nodes,
      bulges: nodes.map(() => 0),
      style: 'flat',
      pitchDeg: 30,
      pitchDegB: 30,
      ridgeAlongFirstEdge: true,
      overhangs: nodes.map(() => 0),
      baseOffset: 0,
      slabThickness: 0.2,
      slopes: { kind: 'membrane', color: 'slate' },
      ends: { kind: 'paint', color: 'white' },
      ...extra,
    } as never
    addWall(doc, 'out', 'l1', at(4.5, 0), at(6, 0))
    return doc
  }

  it('gives way to a terrace filling the strip’s whole height, as thick as the slab or thicker', () => {
    expect(coveredRests(onTerrace({})).has('out')).toBe(true)
    expect(coveredRests(onTerrace({ slabThickness: 0.5 })).has('out')).toBe(true)
  })

  it('stays whole over a thinner terrace, a raised one, a hidden one and a pitched roof', () => {
    for (const extra of [{ slabThickness: 0.1 }, { baseOffset: 0.1 }, { hidden: true }, { style: 'gable' }]) expect(wallRests(onTerrace(extra)).has('out')).toBe(false)
  })
})

describe('v55: rests after a change of a stair', () => {
  const store = () => useHouse.getState()
  /** An upper wall over a stair that stands in the room below. */
  const withStair = () => {
    const doc = addWall(house(), 'over', 'l1', at(-1, 0), at(1, 0))
    doc.stairs.s = { id: 's', levelId: 'ground', at: at(-1.5, 1.2), dir: 0, width: 0.8, finish: DEFAULT_FINISH.stair() }
    doc.railings.r = { id: 'r', levelId: 'l1', nodes: [at(-2, 1), at(2, 1)], kind: 'solid', height: 1, finish: { kind: 'painted', color: '#ffffff' } }
    return doc
  }

  it('are the very ones they were while the stair’s hole stays, and new ones when it moves under a wall', () => {
    store().load(withStair())
    const before = wallRests(store().doc)
    expect(before.get('over')).toEqual([])
    store().commit('Colour', (d) => void (d.stairs.s.finish = { kind: 'wood', color: '#5a3a22' }))
    expect(wallRests(store().doc)).not.toBe(before)
    expect(wallRests(store().doc).get('over')).toBe(before.get('over'))
    store().commit('Move', (d) => void (d.stairs.s.at = at(-1.5, 0)))
    expect(wallRests(store().doc).get('over')).not.toEqual([])
    expect(wallRests(store().doc)).toEqual(wallRests(structuredClone(store().doc)))
    store().undo()
    expect(wallRests(store().doc).get('over')).toBe(before.get('over'))
  })

  it('are worked out from the stairs’ holes alone, and never from a railing', () => {
    const doc = withStair()
    const { stairs } = doc
    // Not in a copy of the house (`{ ...doc, walls }`), so a look at the copy's throws too.
    Object.defineProperties(doc, {
      stairs: { enumerable: false, get: () => (new Error().stack!.includes('stairHoles') ? stairs : expect.unreachable('looked at the stairs')) },
      railings: { enumerable: false, get: () => expect.unreachable('looked at the railings') },
    })
    expect(wallRests(doc).get('over')).toEqual([])
  })
})

describe('a platform’s side beside the walls, to its top', () => {
  it('keeps its side along a window whose sill is lower than its top, and beside a lower railing', () => {
    const doc = house()
    doc.openings.w = { id: 'w', wallId: 'l1-1', offset: 2, flip: false, frame: { kind: 'painted', color: '#f6f1e7' }, leaf: { kind: 'wood', color: '#b98a5e' }, ...structuredClone(OPENING_PRESETS.door), sill: 0.3, height: 1.2 }
    doc.railings.r = { id: 'r', levelId: 'l1', nodes: [at(-2, 0), at(2, 0)], kind: 'solid', height: 0.4, finish: { kind: 'paint', color: 'white' } } as never
    // l1-1 runs along x = 3 from z = -2 to 2; the window is 0.9 wide about z = 0.
    const along = (height: number) => besideStretches(floorWallBodies(doc, 'l1', height), at(2.925, -2), at(2.925, 2))
    const open = (stretches: [number, number][]) => 1 - stretches.reduce((sum, [s, t]) => sum + t - s, 0)
    expect(open(along(0.05))).toBeCloseTo(0, 6)
    expect(open(along(0.45)) * 4).toBeCloseTo(0.9, 6)
    const railing = (height: number) => besideStretches(floorWallBodies(doc, 'l1', height), at(-2, 0.075), at(2, 0.075))
    expect(railing(0.3).length).toBeGreaterThan(0)
    expect(railing(0.45)).toEqual([])
  })
})
