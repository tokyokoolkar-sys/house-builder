import { describe, expect, it } from 'vitest'
import { WALL_CUT_HEIGHT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, closestAlong, pointAt } from './arc'
import { prismTriangles, wallPrisms, type Prism } from './footprint'
import { MITRE_LIMIT, wallJoins, type WallEnd } from './joins'
import { addOpening, at, docWith, type Ends } from './testDocs'
import { withThickness } from './thickness'
import { junctionsOf } from './wallShape'

const HALF = WALL_THICKNESS / 2

/** x1, z1, x2, z2 and, for a curve, bulge */
type Shape = Ends | [...Ends, number]

function build(shapes: Record<string, Shape>): Wall[] {
  return Object.entries(shapes).map(([id, [x1, z1, x2, z2, bulge = 0]]) => ({
    id,
    levelId: 'ground',
    a: at(x1, z1),
    b: at(x2, z2),
    bulge,
    finish: {
      left: { kind: 'plaster', color: 'sage' },
      right: { kind: 'plaster', color: 'ink' },
    },
  }))
}

const prismsOf = (walls: Wall[]) => {
  const joins = wallJoins(walls)
  return new Map(walls.map((wall) => [wall.id, wallPrisms(wall, [], WALL_HEIGHT, joins.get(wall.id)!)]))
}

const spot = (x: number, z: number) => `${+x.toFixed(3) + 0},${+z.toFixed(3) + 0}`

/** The outline points of a wall, rounded to the millimetre. */
const outline = (prisms: Prism[]) => prisms.flatMap((p) => p.corners.map((c) => spot(c.x, c.z)))

/** How far inside a convex, positively wound outline p is; negative outside. */
function depth(corners: Vec2[], p: Vec2): number {
  return Math.min(
    ...corners.flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      return length < 1e-9 ? [] : [((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / length]
    }),
  )
}

describe('wallJoins', () => {
  const joins = (shapes: Record<string, Shape>) => Object.fromEntries(wallJoins(build(shapes)))
  const reach = (end: WallEnd) => (typeof end === 'number' ? end : end.reach)

  it('mitres two axis walls at 90°, so no end face shows at the corner', () => {
    const ends = joins({ x: [0, 0, 4, 0], z: [4, 0, 4, 3] })
    expect(ends.x[0]).toBe(0)
    expect(ends.z[1]).toBe(0)
    expect(reach(ends.x[1])).toBeCloseTo(HALF)
    expect(reach(ends.z[0])).toBeCloseTo(HALF)
  })

  it('keeps every wall of a room whole, however thick each of them is made', () => {
    const sizes = [0.05, 0.15, 0.3, 0.6]
    const wrong: unknown[] = []
    for (const n of sizes)
      for (const e of sizes)
        for (const s of sizes)
          for (const w of sizes) {
            // Drawn so that each wall's left is outside, where its face stays as it grows.
            const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
            const walls = Object.entries({ n, e, s, w }).map(([id, size]) => ({ ...doc.walls[id], ...withThickness(doc, doc.walls[id], size) }))
            const area = [...prismsOf(walls).values()].flat().reduce((sum, prism) => sum + Math.abs(signedArea(prism.corners)), 0)
            // Between the ring of their outer faces and that of their inner ones.
            const [north, east, south, west] = walls.map(wallSides)
            const outside = (4 + east.left + west.left) * (4 + north.left + south.left)
            const inside = (4 - east.right - west.right) * (4 - north.right - south.right)
            if (Math.abs(area - (outside - inside)) > 1e-6) wrong.push([n, e, s, w, area])
          }
    expect(wrong).toEqual([])
  })

  it('keeps two walls of unlike thickness whole where they go all but straight on', () => {
    for (const size of [0.05, 0.3, 0.4, 0.6])
      for (const thicker of ['a', 'b'])
        for (const turn of [0, 0.01, 0.5, 1.4, 2.9, 5.7])
          for (const way of [1, -1]) {
            const out = 4 * Math.tan((turn * Math.PI) / 360) * way
            const doc = docWith({ a: [-4, 0, 0, out], b: [0, out, 4, 0] })
            doc.walls[thicker] = { ...doc.walls[thicker], ...withThickness(doc, doc.walls[thicker], size) }
            const drawn = prismsOf(Object.values(doc.walls))
            for (const id of ['a', 'b']) {
              const area = drawn.get(id)!.reduce((sum, prism) => sum + Math.abs(signedArea(prism.corners)), 0)
              // As long as its line, but for the sliver a square end turns by.
              expect(Math.abs(area / (Math.hypot(4, out) * (id === thicker ? size : WALL_THICKNESS)) - 1), `${size} ${thicker} ${turn} ${way} ${id}`).toBeLessThan(0.01)
            }
          }
  })

  it('ends both walls of a bend the same way, however near its corner is to the limit', () => {
    // One wall's body left of its line and the other's right: at 30 degrees their corner lies just as far off as a mitre may.
    const next = ((seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)(5)
    for (let i = 0; i < 3000; i++) {
      const [heading, size] = [next() * 2 * Math.PI, [0.15, 0.3, 0.6][i % 3]]
      const at = { x: Math.round(next() * 40) / 4 - 5, z: Math.round(next() * 40) / 4 - 5 }
      const away = (angle: number, by: number) => [at.x + Math.cos(angle) * by, at.z + Math.sin(angle) * by] as const
      const doc = docWith({ a: [...away(heading + Math.PI, 4), at.x, at.z], b: [at.x, at.z, ...away(heading + Math.PI / 6, 4)] })
      const walls = Object.values(doc.walls).map((one, k) => ({ ...one, thickness: size, offset: (k === i % 2 ? -1 : 1) * (size / 2) }))
      const ends = wallJoins(walls)
      const [p, q] = [ends.get('a')![1], ends.get('b')![0]].map((end) => (end as Exclude<WallEnd, number>).planes[0])
      // The two walls meet along one line: their cuts lie on it, each on its own side.
      expect(Math.max(Math.abs(p.nx + q.nx), Math.abs(p.nz + q.nz), Math.abs(p.min + q.min)), `${i} ${heading}`).toBeLessThan(1e-6)
    }
  })

  it("keeps v1's square ends where three or more axis walls meet", () => {
    expect(joins({ a: [0, 0, 4, 0], b: [4, 0, 8, 0], stem: [4, 0, 4, 3] })).toEqual({
      a: [0, 0],
      b: [0, 0],
      stem: [-HALF, 0],
    })
  })

  it('leaves a straight run flush, slanted or curved', () => {
    expect(joins({ a: [0, 0, 2, 2], b: [2, 2, 4, 4] })).toEqual({
      a: [0, 0],
      b: [0, 0],
    })
    // Two half circles run smoothly into each other.
    expect(joins({ a: [0, 0, 4, 0, 2], b: [0, 0, 4, 0, -2] })).toEqual({
      a: [0, 0],
      b: [0, 0],
    })
  })

  it('leaves the run of a T flush and cuts only the slanted stem', () => {
    const ends = joins({
      a: [0, 0, 0, 2],
      b: [0, 2, 0, 4],
      stem: [0, 2, 3, 5],
    })
    expect(ends.a).toEqual([0, 0])
    expect(ends.b).toEqual([0, 0])
    expect(ends.stem[0]).not.toBe(0)
  })

  it('mitres a 45° corner without reaching the limit', () => {
    const ends = joins({ x: [-4, 0, 0, 0], d: [0, 0, -3, 3] })
    expect(reach(ends.x[1])).toBeCloseTo(HALF / Math.tan(Math.PI / 8))
    expect(reach(ends.d[0])).toBeCloseTo(HALF / Math.tan(Math.PI / 8))
  })

  it('cuts a sharp corner flat at twice the thickness', () => {
    const ends = joins({ x: [-4, 0, 0, 0], d: [0, 0, -4, 1] })
    expect(reach(ends.x[1])).toBe(MITRE_LIMIT)
    expect(reach(ends.d[0])).toBe(MITRE_LIMIT)
  })
})

describe('wallPrisms at junctions', () => {
  it('meets at a slanted right angle in the same square corner as v1', () => {
    // A corner of a 45° rectangle, at the origin.
    const prisms = prismsOf(build({ p: [-2, -2, 0, 0], q: [0, 0, 2, -2] }))
    const tip = HALF * Math.SQRT2
    for (const id of ['p', 'q']) {
      expect(outline(prisms.get(id)!)).toContain(spot(0, tip))
      expect(outline(prisms.get(id)!)).toContain(spot(0, -tip))
    }
  })

  it('meets a slanted right angle of two thicknesses in the line through both corners (v12)', () => {
    const walls = build({ p: [-2, -2, 0, 0], q: [0, 0, 2, -2] })
    walls[0].thickness = 0.3
    const prisms = prismsOf(walls)
    const [a, b] = [0.15 / Math.SQRT2, 0.075 / Math.SQRT2]
    for (const id of ['p', 'q']) {
      // Where the outer faces cross, and where the inner ones do.
      expect(outline(prisms.get(id)!)).toContain(spot(b - a, a + b))
      expect(outline(prisms.get(id)!)).toContain(spot(a - b, -a - b))
    }
  })

  it('meets an axis right angle in one shared mitre line', () => {
    const prisms = prismsOf(build({ x: [0, 0, 4, 0], z: [4, 0, 4, 3] }))
    // Both walls run to the outer and the inner corner of the square join.
    for (const id of ['x', 'z']) {
      expect(outline(prisms.get(id)!)).toContain(spot(4 + HALF, -HALF))
      expect(outline(prisms.get(id)!)).toContain(spot(4 - HALF, HALF))
    }
  })

  it('meets a 45° corner in one shared mitre line', () => {
    const prisms = prismsOf(build({ x: [-4, 0, 0, 0], d: [0, 0, -3, 3] }))
    const outer = spot(HALF / Math.tan(Math.PI / 8), -HALF)
    const inner = spot(-HALF / Math.tan(Math.PI / 8), HALF)
    for (const id of ['x', 'd']) {
      expect(outline(prisms.get(id)!)).toContain(outer)
      expect(outline(prisms.get(id)!)).toContain(inner)
    }
  })

  it('stops a flat-cut corner at the limit along each wall', () => {
    const corners = prismsOf(build({ x: [-4, 0, 0, 0], d: [0, 0, -4, 1] }))
      .get('x')!
      .flatMap((p) => p.corners)
    expect(Math.max(...corners.map((c) => c.x))).toBeCloseTo(MITRE_LIMIT)
    // The outer face of x runs right up to the limit.
    expect(outline([{ corners, bottom: 0, top: 3 }])).toContain(spot(MITRE_LIMIT, -HALF))
  })

  it("stops a slanted stem at the run's near face", () => {
    const prisms = prismsOf(build({ a: [0, 0, 0, 2], b: [0, 2, 0, 4], stem: [0, 2, 3, 5] }))
    const xs = prisms.get('stem')!.flatMap((p) => p.corners.map((c) => c.x))
    expect(Math.min(...xs)).toBeCloseTo(HALF)
  })

  const cases: Record<string, Record<string, Shape>> = {
    '45° corner': { x: [-4, 0, 0, 0], d: [0, 0, -3, 3] },
    '135° corner': { x: [-4, 0, 0, 0], d: [0, 0, 3, 3] },
    'sharp corner': { x: [-4, 0, 0, 0], d: [0, 0, -4, 1] },
    'slanted T': { a: [-3, 0, 0, 0], b: [0, 0, 3, 0], s: [0, 0, 2, 2] },
    'T with two stems': {
      a: [-3, 0, 0, 0],
      b: [0, 0, 3, 0],
      n: [0, 0, 0, 3],
      d: [0, 0, 3, 3],
    },
    'eight ways': {
      e: [0, 0, 3, 0],
      se: [0, 0, 3, 3],
      s: [0, 0, 0, 3],
      sw: [0, 0, -3, 3],
      w: [0, 0, -3, 0],
      nw: [0, 0, -3, -3],
      n: [0, 0, 0, -3],
      ne: [0, 0, 3, -3],
    },
    'bent run with a stem': {
      a: [-3, 0, 0, 0],
      b: [0, 0, 3, 1],
      s: [0, 0, 0, 3],
    },
    'side bowed out': { n: [0, 0, 4, 0], e: [4, 0, 4, 4, 1], s: [4, 4, 0, 4] },
    'side bowed in': { n: [0, 0, 4, 0], e: [4, 0, 4, 4, -1], s: [4, 4, 0, 4] },
    'side bowed into a half circle': {
      n: [0, 0, 4, 0],
      e: [4, 0, 4, 4, -2],
      s: [4, 4, 0, 4],
    },
    'side bowed nearly into a half circle': {
      n: [0, 0, 4, 0],
      e: [4, 0, 4, 4, -1.75],
      s: [4, 4, 0, 4],
    },
    'D shape': { chord: [0, 0, 4, 0], arc: [0, 0, 4, 0, 2] },
    'walls into a tower': {
      a: [0, 0, 4, 0, 2],
      b: [0, 0, 4, 0, -2],
      w: [4, 0, 7, 0],
      d: [0, 0, -3, 3],
    },
    'round room touching a side': {
      w: [0, 0, 4, 0],
      e: [4, 0, 8, 0],
      p: [4, 0, 2, 2, -0.5857864376],
      q: [4, 0, 6, 2, 0.5857864376],
    },
    'two arcs at a corner': { a: [0, 0, 4, 0, 1], b: [4, 0, 4, 4, 1] },
    'stem inside a nearly straight curved run': {
      p: [0, 0, 2, -1],
      q: [0, 0, 1, -3],
      r: [0, 0, -1, -1, 0.5],
    },
    // A stub shorter than the cut beside it, as a crossing near a free end leaves.
    'stem past a short stub': {
      run: [0, 0, 0, 2],
      stub: [0, 0, 0, -0.1],
      stem: [0, 0, -1.2, -2],
    },
  }

  /** Samples every junction for points two walls both cover, and points of a wall that none covers. */
  function flaws(walls: Wall[], { radius, step, margin }: { radius: number; step: number; margin: number }) {
    const prisms = prismsOf(walls)
    const overlaps: string[] = []
    const gaps: string[] = []
    for (const meeting of junctionsOf(walls).filter((m) => m.length > 1)) {
      const junction = meeting[0].end === 0 ? meeting[0].wall.a : meeting[0].wall.b
      for (let dx = -radius; dx <= radius; dx += step) {
        for (let dz = -radius; dz <= radius; dz += step) {
          const p = { x: junction.x + dx, z: junction.z + dz }
          const depths = walls.map((wall) => Math.max(-1, ...prisms.get(wall.id)!.map((q) => depth(q.corners, p))))
          if (depths.filter((d) => d > margin).length > 1) overlaps.push(spot(p.x, p.z))
          // Clearly within some wall's own thickness, short of its ends.
          const belongs = walls.some((wall) => {
            const along = closestAlong(wall, p)
            const on = pointAt(wall, along)
            const within = along > 1e-3 && along < arcLength(wall) - 1e-3
            return within && Math.hypot(on.x - p.x, on.z - p.z) < HALF - 2 * margin
          })
          // A point on a seam between two prisms counts as covered.
          if (belongs && Math.max(...depths) < -margin) gaps.push(spot(p.x, p.z))
        }
      }
    }
    return { overlaps, gaps }
  }

  it.each(Object.entries(cases))('leaves no gap and no overlap seen from above: %s', (_name, shapes) => {
    const { overlaps, gaps } = flaws(build(shapes), {
      radius: 0.6,
      step: 0.0173,
      margin: 0.004,
    })
    expect(overlaps.slice(0, 5), `${overlaps.length} overlapping samples`).toEqual([])
    expect(gaps.slice(0, 5), `${gaps.length} uncovered samples`).toEqual([])
  })

  const RAYS: Record<string, [number, number]> = {
    e: [3, 0],
    se: [3, 3],
    s: [0, 3],
    sw: [-3, 3],
    w: [-3, 0],
    nw: [-3, -3],
    n: [0, -3],
    ne: [3, -3],
  }
  const choose = (names: string[], count: number): string[][] =>
    count === 0
      ? [[]]
      : names.flatMap((name, i) => choose(names.slice(i + 1), count - 1).map((rest) => [name, ...rest]))

  it.each([3, 4])('leaves neither at any junction of %i walls on 45° rays', (count) => {
    const flawed = choose(Object.keys(RAYS), count).filter((names) => {
      const walls = build(Object.fromEntries(names.map((name) => [name, [0, 0, ...RAYS[name]]])))
      const { overlaps, gaps } = flaws(walls, {
        radius: 0.2,
        step: 0.0047,
        margin: 0.001,
      })
      return overlaps.length + gaps.length > 0
    })
    expect(flawed.map((names) => names.join(' '))).toEqual([])
  })
})

describe('wallPrisms along a wall', () => {
  it('draws a curved band centred on the arc, with each long side tagged', () => {
    const [wall] = build({ w: [0, 0, 4, 0, 2] })
    const prisms = wallPrisms(wall, [], WALL_HEIGHT, [0, 0])
    expect(prisms).toHaveLength(63)
    for (const { corners } of prisms) {
      expect(signedArea(corners)).toBeGreaterThan(0)
      for (const corner of corners) {
        const radius = Math.hypot(corner.x - 2, corner.z)
        expect(Math.abs(radius - 2)).toBeCloseTo(HALF)
        // Eastward bowing to -z: left is the outside of the circle.
        if (corner.face === 'left') expect(radius).toBeCloseTo(2 + HALF)
        if (corner.face === 'right') expect(radius).toBeCloseTo(2 - HALF)
      }
    }
    // Only the two ends of the wall have end faces; the seams are not drawn. v42: they are named ends.
    expect(prisms.flatMap((p) => p.corners).filter((c) => c.face === 'end')).toHaveLength(2)
    expect(prisms.flatMap((p) => p.corners).filter((c) => c.face === 'chalk')).toHaveLength(0)
  })

  it('bends the band over a bare hole along the arc, as over glass (SPEC v16 rule 7)', () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', Math.PI, 'windowSmall')
    doc.openings.o.fill = 'none'
    const wall = { ...doc.walls.w, bulge: 2 }
    const prisms = wallPrisms(wall, Object.values(doc.openings), WALL_HEIGHT, [0, 0])
    const over = prisms.filter((p) => p.top < WALL_HEIGHT || p.bottom > 0)
    expect(new Set(over.map((p) => `${p.bottom}-${p.top}`))).toEqual(new Set(['0-1.2', '2-3']))
    // The wall's own stations, not one chord each.
    expect(over.length).toBeGreaterThan(2)
    // Every corner stays on the arc band, and the pieces end on the radial cuts at offset ± width / 2.
    for (const c of over.flatMap((p) => p.corners)) expect(Math.abs(Math.hypot(c.x - 2, c.z) - 2)).toBeLessThanOrEqual(HALF + 1e-6)
    const angles = over.flatMap((p) => p.corners.map((c) => Math.atan2(c.z, c.x - 2)))
    expect(Math.min(...angles)).toBeCloseTo(-Math.PI / 2 - 0.2, 4)
    expect(Math.max(...angles)).toBeCloseTo(-Math.PI / 2 + 0.2, 4)
  })

  it('drops a cut wall to the cut height', () => {
    const [wall] = build({ w: [0, 0, 4, 0, 1] })
    const prisms = wallPrisms(wall, [], WALL_CUT_HEIGHT, [0, 0])
    expect(new Set(prisms.map((p) => p.top))).toEqual(new Set([WALL_CUT_HEIGHT]))
  })
})

describe('prismTriangles', () => {
  it('faces every triangle outwards, in the group of its paint', () => {
    const square: Prism = {
      corners: [
        { x: 0, z: -1, face: 'left' },
        { x: 4, z: -1, face: 'chalk' },
        { x: 4, z: 1, face: 'right' },
        { x: 0, z: 1, face: null },
      ],
      bottom: 0,
      top: 3,
    }
    const normals = prismTriangles([square]).map((positions) => {
      const found: string[] = []
      for (let i = 0; i < positions.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.slice(i, i + 9)
        const u = [bx - ax, by - ay, bz - az]
        const v = [cx - ax, cy - ay, cz - az]
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        found.push(n.map((value) => Math.sign(value) + 0).join())
      }
      return [...new Set(found)].sort()
    })
    // chalk: top, bottom and the east end; left looks to -z, right to +z.
    expect(normals).toEqual([['0,-1,0', '0,1,0', '1,0,0'], ['0,0,-1'], ['0,0,1']])
  })
})
