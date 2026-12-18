// v39 (SPEC v39 rules 8 and 9): a void's railing along its curved edges: where it runs (no railing along a curved wall,
// the guard tested along the arc), its posts, rail and glass, and the walker it stops.
import { describe, expect, it } from 'vitest'
import { RAILING_HEIGHT, STEP_UP, WALKER_RADIUS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { distance } from '../../core/geometry'
import { levelBase } from '../../core/levels'
import type { HouseDoc, Vec2, Void } from '../../core/types'
import { meetings } from '../../scene/walk/meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState, type WalkWorld } from '../../scene/walk/walker'
import { arcLength, arcOf, closestAlong, pointAt, tangentAt } from '../walls/arc'
import { POST_GAP_MAX, POST_SIZE, RAIL_SAG, RAIL_TURN, RAIL_WIDTH, railingParts, runPieces, voidRuns, type Run } from './railing'
import { addWall, at, house, rect } from './testDocs'

const voidOf = (nodes: Vec2[], bulges?: number[]): Void => ({
  id: 'v',
  levelId: 'l1',
  nodes,
  ...(bulges ? { bulges } : {}),
  railing: true,
  railingFinish: DEFAULT_FINISH.steel(),
})
const withVoid = (shape: Void, doc = house()) => {
  doc.voids.v = shape
  return doc
}
const curveOf = (run: Run) => ({ a: run[0], b: run[1], bulge: run[2] ?? 0 })
const R = 2.5

/** Two levels, each with a ring of two half-circle walls of radius R about the origin. */
function ringHouse(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'l1', height: 3 },
  ]
  for (const levelId of ['ground', 'l1']) {
    addWall(doc, `${levelId}-n`, levelId, at(-R, 0), at(R, 0)).walls[`${levelId}-n`].bulge = R
    addWall(doc, `${levelId}-s`, levelId, at(R, 0), at(-R, 0)).walls[`${levelId}-s`].bulge = R
  }
  return doc
}
/** A round void of radius r about the origin. */
const disc = (r: number) => voidOf([at(-r, 0), at(r, 0)], [r, r])

describe('where a curved edge’s railing runs (rule 8)', () => {
  it('runs along a bowed edge as one curved run, the straight edges as before', () => {
    const runs = voidRuns(withVoid(voidOf(rect(-2.5, -1.5, -0.5, 0.5), [0.4, 0, 0, 0])), voidOf(rect(-2.5, -1.5, -0.5, 0.5), [0.4, 0, 0, 0]))
    expect(runs).toHaveLength(4)
    expect(runs[0]).toEqual([at(-2.5, -1.5), at(-0.5, -1.5), 0.4])
    expect(runs.slice(1).every((run) => run.length === 2)).toBe(true)
  })

  it('a straight void’s runs are exactly as before: no third item', () => {
    const shape = voidOf(rect(-1, -1, 1, 1))
    expect(voidRuns(withVoid(shape), shape)).toEqual([
      [at(-1, -1), at(1, -1)],
      [at(1, -1), at(1, 1)],
      [at(1, 1), at(-1, 1)],
      [at(-1, 1), at(-1, -1)],
    ])
  })

  it('a round void is railed all round, by its two half circles', () => {
    const shape = voidOf([at(0.9, 0), at(2.1, 0)], [0.6, 0.6])
    const runs = voidRuns(withVoid(shape), shape)
    expect(runs).toEqual([
      [at(0.9, 0), at(2.1, 0), 0.6],
      [at(2.1, 0), at(0.9, 0), 0.6],
    ])
  })

  it('has none along a curved wall of its level within 10 cm, and runs all round 20 cm in from it', () => {
    expect(voidRuns(withVoid(disc(R), ringHouse()), disc(R))).toEqual([])
    expect(voidRuns(withVoid(disc(R - 0.05), ringHouse()), disc(R - 0.05))).toEqual([])
    const inside = voidRuns(withVoid(disc(R - 0.2), ringHouse()), disc(R - 0.2))
    expect(inside).toHaveLength(2)
    expect(inside.every((run) => Math.abs(run[2] ?? 0) === R - 0.2)).toBe(true)
  })

  it('a curved edge only partly along a curved wall is railed on the rest, on the same circle', () => {
    // A 1 m round void touching the inside of the ring, 5 cm in, at its north point (0, 2.45): its top half (edge 1)
    // runs along the ring only round there, where the two are near parallel; its bottom half (edge 0) is all open.
    const shape = voidOf([at(-1, 1.45), at(1, 1.45)], [1, 1])
    const runs = voidRuns(withVoid(shape, ringHouse()), shape)
    expect(runs).toHaveLength(3)
    expect(runs[0]).toEqual([at(-1, 1.45), at(1, 1.45), 1])
    const [east, west] = runs.slice(1)
    for (const run of [east, west]) {
      const arc = arcOf(curveOf(run))!
      expect(arc.radius).toBeCloseTo(1, 6)
      expect(distance(arc.center, at(0, 1.45))).toBeLessThan(1e-6)
    }
    // The gap between them is round the top: about 9.7° either side of it (x ≈ ±0.17), where the void's circle turns
    // more than ARC_PARALLEL (a sine of 0.1) off the ring's, though it is within 10 cm of it out to about 23.6°.
    expect(east[0]).toEqual(at(1, 1.45))
    expect(west[1]).toEqual(at(-1, 1.45))
    for (const end of [east[1], west[0]]) {
      expect(Math.abs(end.x)).toBeGreaterThan(0.15)
      expect(Math.abs(end.x)).toBeLessThan(0.19)
    }
  })

  it('stops along a curved wall exactly at the wall’s end, as a straight edge does', () => {
    // A unit round void about the origin; on level 1 a half-circle wall on its +z half. Its top half (edge 1) runs along
    // the wall; its bottom half is railed right to the wall's ends, not 10 cm short of them (the reviewer's case).
    const doc = house()
    addWall(doc, 'arc', 'l1', at(1, 0), at(-1, 0)).walls.arc.bulge = 1
    const runs = voidRuns(withVoid(disc(1), doc), disc(1))
    expect(runs).toHaveLength(1)
    const [a, b, bulge] = runs[0]
    // Where it stops is found by halving the walk's step down to 0.1 mm (stretches).
    expect(distance(a, at(-1, 0))).toBeLessThan(0.001)
    expect(distance(b, at(1, 0))).toBeLessThan(0.001)
    expect(bulge).toBeCloseTo(1, 3)
  })

  it('a straight edge is never along a curved wall, nor a curved edge along a straight one', () => {
    // A square whose north edge, z = -2.45, touches the inside of the ring 5 cm in from its line.
    const square = voidOf(rect(-0.2, -2.45, 0.2, -1.85))
    const straight = voidRuns(withVoid(square, ringHouse()), square)
    expect(straight.some(([a, b]) => a.z === -2.45 && b.z === -2.45)).toBe(true)
    // Level 1's partition along z = 0, and an edge 5 cm off it, bowed 4 cm towards it.
    const partition = (doc: HouseDoc) => addWall(doc, 'p', 'l1', at(-2, 0), at(2, 0))
    const bent = voidOf(rect(-1, 0.05, 1, 1), [0.04, 0, 0, 0])
    const runs = voidRuns(withVoid(bent, partition(house())), bent)
    expect(runs[0]).toEqual([at(-1, 0.05), at(1, 0.05), 0.04])
    // The same edge straight is along the partition: no railing there.
    const flat = voidOf(rect(-1, 0.05, 1, 1))
    expect(voidRuns(withVoid(flat, partition(house())), flat)).toHaveLength(3)
  })

  it('tests the guard along the arc: none where its bow leaves the floor', () => {
    // Edge 0 bowed 0.5 m out past z = -1.8, to z = -2.3: past the slab's edge (-2.077) in its middle.
    const shape = voidOf(rect(-1, -1.8, 1, 0), [0.5, 0, 0, 0])
    const runs = voidRuns(withVoid(shape), shape)
    const curved = runs.filter((run) => run.length === 3)
    expect(curved).toHaveLength(2)
    const whole = arcOf({ a: at(-1, -1.8), b: at(1, -1.8), bulge: 0.5 })!
    for (const run of curved) {
      const arc = arcOf(curveOf(run))!
      expect(arc.radius).toBeCloseTo(whole.radius, 6)
      expect(distance(arc.center, whole.center)).toBeLessThan(1e-6)
      // Each stays where the floor beyond is: the railing's far side short of the slab's edge.
      for (const t of [0, 0.5, 1]) expect(pointAt(curveOf(run), arcLength(curveOf(run)) * t).z).toBeGreaterThan(-2.075 + 0.07)
    }
  })
})

describe('a curved run’s posts, rail and glass (rule 8)', () => {
  const run: Run = [at(-2.5, -1.5), at(-0.5, -1.5), 0.4]
  const curve = curveOf(run)
  const length = arcLength(curve)
  const parts = railingParts([run])
  const along = (p: Vec2) => closestAlong(curve, p)
  const offArc = (p: Vec2) => distance(p, pointAt(curve, along(p)))
  const turnOf = (t: number) => {
    const u = tangentAt(curve, t)
    return Math.atan2(-u.z, u.x)
  }

  it('spaces its posts equally along the arc, at most 1.2 m apart, each on it and turned to it', () => {
    const bays = Math.ceil(length / POST_GAP_MAX)
    expect(parts.posts).toHaveLength(bays + 1)
    const ts = parts.posts.map(({ at: p }) => along(p)).sort((p, q) => p - q)
    ts.forEach((t, i) => expect(t).toBeCloseTo((length * i) / bays, 6))
    for (const post of parts.posts) {
      expect(offArc(post.at)).toBeLessThan(1e-9)
      expect(Math.cos(post.turn - turnOf(along(post.at)))).toBeCloseTo(1, 9)
    }
  })

  it('draws the rail in short straight pieces along the arc, each lengthened just enough to close its joints', () => {
    // Radius 1.45 m, 87.3° of sweep: a piece may turn 2·acos(1 - 0.005/1.45) = 9.5° (RAIL_SAG), so 10 pieces, 5 a bay.
    const { radius, sweep } = arcOf(curve)!
    expect(parts.rails).toHaveLength(10)
    const step = Math.abs(sweep) / parts.rails.length
    for (const rail of parts.rails) {
      // A chord's middle (an end piece's shifted along it for the end's half width): inside the arc by at most the
      // piece's sagitta, which is within RAIL_SAG.
      expect(offArc(rail.at)).toBeLessThan(radius * (1 - Math.cos(step / 2)) + 1e-9)
      expect(offArc(rail.at)).toBeLessThan(RAIL_SAG)
    }
    // Their lengths are the chords', plus half the rail's width at each end and, at each joint, the width times
    // tan(half the turn there).
    const total = parts.rails.reduce((sum, rail) => sum + rail.length, 0)
    const chords = parts.rails.length * 2 * radius * Math.sin(step / 2)
    expect(total).toBeCloseTo(chords + RAIL_WIDTH + (parts.rails.length - 1) * RAIL_WIDTH * Math.tan(step / 2), 9)
    // Neighbours meet: each piece's end reaches its neighbour's start, so no gap opens on the outside.
    const ends = (rail: (typeof parts.rails)[number]) => {
      const u = { x: Math.cos(rail.turn), z: -Math.sin(rail.turn) }
      const h = rail.length / 2
      return [
        { x: rail.at.x - u.x * h, z: rail.at.z - u.z * h },
        { x: rail.at.x + u.x * h, z: rail.at.z + u.z * h },
      ]
    }
    const sorted = [...parts.rails].sort((p, q) => along(p.at) - along(q.at))
    for (let i = 1; i < sorted.length; i++) expect(along(ends(sorted[i - 1])[1])).toBeGreaterThan(along(ends(sorted[i])[0]) + 1e-4)
  })

  it('fills each bay with glass pieces, the post’s width left at each post', () => {
    const bays = Math.ceil(length / POST_GAP_MAX)
    const { radius, sweep } = arcOf(curve)!
    expect(parts.panels).toHaveLength(10)
    const step = Math.abs(sweep) / parts.panels.length
    const glass = parts.panels.reduce((sum, panel) => sum + panel.length, 0)
    expect(glass).toBeCloseTo(parts.panels.length * 2 * radius * Math.sin(step / 2) - bays * POST_SIZE, 9)
    for (const panel of parts.panels) expect(offArc(panel.at)).toBeLessThan(RAIL_SAG)
  })

  it('cuts a curve no finer than it needs: at most RAIL_SAG off the arc and RAIL_TURN a piece, a whole number a bay', () => {
    const pieces = (radius: number) => runPieces([at(-radius, 0), at(radius, 0), radius]).length
    // 0.25 m (the smallest round void): 15° a piece, 12 in its one bay.
    expect(pieces(0.25)).toBe(12)
    // 1 m: 11.5° a piece (5 mm) needs 16; 3 bays, so 6 each.
    expect(pieces(1)).toBe(18)
    // 5 m: 5.1° a piece needs 36; 14 bays, so 3 each.
    expect(pieces(5)).toBe(42)
    expect(RAIL_TURN).toBeCloseTo(Math.PI / 12, 12)
  })

  it('a straight run’s parts are as before', () => {
    const straight = railingParts([[at(0, 0), at(2, 0)]])
    expect(straight.posts.map((post) => post.at)).toEqual([at(0, 0), at(1, 0), at(2, 0)])
    expect(straight.rails).toEqual([{ at: at(1, 0), length: 2 + RAIL_WIDTH, turn: 0 }])
    expect(straight.panels.map((panel) => panel.length)).toEqual([1 - POST_SIZE, 1 - POST_SIZE])
  })

  it('a round void’s two half circles share their posts at its points', () => {
    const round = railingParts([
      [at(0.9, 0), at(2.1, 0), 0.6],
      [at(2.1, 0), at(0.9, 0), 0.6],
    ])
    const half = arcLength({ a: at(0.9, 0), b: at(2.1, 0), bulge: 0.6 })
    expect(round.posts).toHaveLength(2 * Math.ceil(half / POST_GAP_MAX))
  })
})

describe('a run bowed less than an arc can be (walls/planar TOLERANCE, 1e-6 m)', () => {
  it('draws and walks as the straight run, as the slab draws its edge', () => {
    const tiny: Run = [at(0, 0), at(2, 0), 1e-7]
    expect(runPieces(tiny)).toEqual([[at(0, 0), at(2, 0)]])
    expect(railingParts([tiny])).toEqual(railingParts([[at(0, 0), at(2, 0)]]))
  })

  it('a 5.6 m edge bowed 1 cm, left a few centimetres of guard by another void, draws and walks (the reviewer’s crash)', () => {
    const shape = voidOf(rect(-2.8, -1.5, 2.8, 0.5), [0.01, 0, 0, 0])
    const doc = withVoid(shape)
    doc.voids.w = { ...voidOf(rect(-2.75, -1.9, 2.9, -1.512)), id: 'w' }
    const runs = voidRuns(doc, shape)
    // The guarded leftover of the bowed edge carries a bulge under the tolerance.
    expect(runs.some((run) => run[2] !== undefined && Math.abs(run[2]) <= 1e-6)).toBe(true)
    expect(() => railingParts(runs)).not.toThrow()
    expect(() => meetings(doc)).not.toThrow()
  })
})

describe('the walker at a curved railing (rule 9)', () => {
  const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
  const yaw = (dx: number, dz: number) => Math.atan2(-dx, -dz)
  function walk(world: WalkWorld, state: WalkState, seconds: number): WalkState {
    let s = state
    for (let i = 0; i < Math.round(seconds * 60); i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
    return s
  }

  it('has a body per drawn piece, and is stopped by the railing of a round void wherever it walks in', () => {
    const shape = voidOf([at(-0.8, 0), at(0.8, 0)], [0.8, 0.8])
    const doc = withVoid(shape)
    const floor = levelBase(doc, 'l1')
    const bodies = meetings(doc).blockers.filter((b) => Math.abs(b.bottom - floor) < 1e-9 && Math.abs(b.top - floor - RAILING_HEIGHT) < 1e-9)
    expect(bodies).toHaveLength(voidRuns(doc, shape).flatMap(runPieces).length)
    const world = walkWorld(doc)
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-0.6, -0.8],
    ]) {
      const start = standAt(world, at(-2 * dx, -1.6 * dz), floor + STEP_UP)!
      const end = walk(world, { ...start, yaw: yaw(dx, dz) }, 4)
      // Stopped outside the ring: the railing's outer face plus the walker's radius, give or take a piece's sagitta.
      expect(Math.hypot(end.position.x, end.position.z)).toBeGreaterThan(0.8 + RAIL_WIDTH / 2 + WALKER_RADIUS - 0.01)
      expect(end.position.y).toBeCloseTo(start.position.y, 6)
    }
  })
})
