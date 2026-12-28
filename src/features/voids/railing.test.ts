// Where a void's railing runs, and the posts, rail and glass it is made of.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { stairArrival } from '../../core/stairs'
import type { HouseDoc, Stair, Void, Wall } from '../../core/types'
import { type Run, railingParts, railingRuns, stairRuns, voidRuns } from './railing'
import { addWall, at, house, rect } from './testDocs'

const wall = (x1: number, z1: number, x2: number, z2: number, bulge = 0): Wall => ({
  id: `${x1},${z1},${x2},${z2}`,
  levelId: 'l1',
  a: at(x1, z1),
  b: at(x2, z2),
  bulge,
  finish: {
    left: { kind: 'plaster', color: 'chalk' },
    right: { kind: 'plaster', color: 'chalk' },
  },
})

const square = rect(0, 0, 4, 4)
/** The runs along the square's first edge, from (0, 0) to (4, 0), as [from x, to x]. */
const firstEdge = (...walls: Wall[]) =>
  railingRuns(square, walls)
    .filter(([a, b]) => a.z === 0 && b.z === 0)
    .map(([a, b]) => [a.x, b.x])

describe('railingRuns', () => {
  it('rails every edge when no wall is near', () => {
    expect(railingRuns(square, [])).toEqual([
      [at(0, 0), at(4, 0)],
      [at(4, 0), at(4, 4)],
      [at(4, 4), at(0, 4)],
      [at(0, 4), at(0, 0)],
    ])
  })

  it('skips an edge along a wall, whichever way the wall was drawn', () => {
    expect(firstEdge(wall(0, 0, 4, 0))).toEqual([])
    expect(firstEdge(wall(5, 0, -1, 0))).toEqual([])
    expect(railingRuns(square, [wall(0, 0, 4, 0)])).toHaveLength(3)
  })

  it('counts a wall within 0.1 m of the edge, and no further', () => {
    expect(firstEdge(wall(0, 0.1, 4, 0.1))).toEqual([])
    expect(firstEdge(wall(0, -0.09, 4, -0.09))).toEqual([])
    expect(firstEdge(wall(0, 0.11, 4, 0.11))).toEqual([[0, 4]])
  })

  it('skips only the stretch the wall overlaps', () => {
    expect(firstEdge(wall(1, 0, 2.5, 0))).toEqual([
      [0, 1],
      [2.5, 4],
    ])
    expect(firstEdge(wall(-2, 0, 1.5, 0))).toEqual([[1.5, 4]])
  })

  it('merges walls that meet or overlap along an edge', () => {
    expect(firstEdge(wall(1, 0, 2, 0), wall(2, 0, 3, 0), wall(1.5, 0, 2.5, 0))).toEqual([
      [0, 1],
      [3, 4],
    ])
  })

  it('leaves out a leftover too short to hold a post', () => {
    expect(firstEdge(wall(0.02, 0, 4, 0))).toEqual([])
  })

  it('is not stopped by a wall that crosses or meets the edge at an angle', () => {
    expect(firstEdge(wall(2, -1, 2, 1))).toEqual([[0, 4]])
    expect(firstEdge(wall(0, 0, 4, 0.5))).toEqual([[0, 4]])
  })

  it('works on a slanted edge', () => {
    const triangle = [at(0, 0), at(3, 3), at(0, 3)]
    const runs = railingRuns(triangle, [wall(0, 0, 1, 1)])
    expect(runs[0]).toEqual([{ x: expect.closeTo(1), z: expect.closeTo(1) }, at(3, 3)])
    expect(runs).toHaveLength(3)
  })

  it('treats a curved wall as never running along a straight edge', () => {
    expect(firstEdge(wall(0, 0, 4, 0, 0.01))).toEqual([[0, 4]])
  })
})

describe('voidRuns', () => {
  const half: Void = {
    id: 'v',
    levelId: 'l1',
    nodes: rect(0, -2, 3, 2),
    railing: true,
    railingFinish: { kind: 'metal', color: '#6e757d' },
  }
  const edges = (doc: HouseDoc, shape = half) => voidRuns(doc, shape)

  it('rails only the open edge of a void that covers half a room', () => {
    expect(edges(house())).toEqual([[at(0, 2), at(0, -2)]])
  })

  it('has none while the railing is off', () => {
    expect(
      edges(house(), {
        ...half,
        railing: false,
        railingFinish: { kind: 'metal', color: '#6e757d' },
      }),
    ).toEqual([])
  })

  it('ignores walls of other levels, and counts a tall wall rising from below', () => {
    const doc = addWall(house(), 'low', 'ground', at(0, -2), at(0, 2))
    expect(edges(doc)).toHaveLength(1)
    doc.walls.low.heightTo = 'l1'
    expect(edges(doc)).toEqual([])
  })

  it('stands no railing between two voids that share an edge', () => {
    const doc = house()
    doc.voids.w = {
      id: 'w',
      levelId: 'l1',
      nodes: rect(-1, -1, 0, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const east: Void = {
      id: 'e',
      levelId: 'l1',
      nodes: rect(0, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    doc.voids.e = east
    const runs = [...edges(doc, doc.voids.w), ...edges(doc, east)]
    expect(runs.some(([a, b]) => a.x === 0 && b.x === 0)).toBe(false)
    // The outer edges of the joined hole keep theirs: 2 m long and 1 m short sides, three each.
    expect(runs).toHaveLength(6)
  })

  it('takes the side from the winding, so a void thinner than the look past the edge is railed right', () => {
    const doc = house()
    doc.voids.a = {
      id: 'a',
      levelId: 'l1',
      nodes: rect(-1, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const thin: Void = {
      id: 'b',
      levelId: 'l1',
      nodes: rect(-1, 1, 1, 1.1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    doc.voids.b = thin
    const onLine = (z: number) => (run: Run) => run[0].z === z && run[1].z === z
    expect(edges(doc, thin).some(onLine(1))).toBe(false)
    expect(edges(doc, thin).some(onLine(1.1))).toBe(true)
    expect(edges(doc, doc.voids.a).some(onLine(1))).toBe(false)
  })

  it('stands none for a void inside a bigger void', () => {
    const doc = house()
    doc.voids.big = {
      id: 'big',
      levelId: 'l1',
      nodes: rect(-2, -1.5, 2, 1.5),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(
      edges(doc, {
        id: 'small',
        levelId: 'l1',
        nodes: rect(-1, -1, 1, 1),
        railing: true,
        railingFinish: { kind: 'metal', color: '#6e757d' },
      }),
    ).toEqual([])
  })

  it('stops where the floor stops: past the room, or at a stair hole', () => {
    const doc = house()
    // Reaches past the east wall: rails only up to the slab edge.
    const EDGE = 3 + WALL_THICKNESS / 2
    const past: Void = {
      id: 'p',
      levelId: 'l1',
      nodes: rect(1, -1, 4, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    for (const [a, b] of edges(doc, past)) {
      expect(Math.max(a.x, b.x)).toBeLessThanOrEqual(EDGE + 1e-3)
    }
    const north = edges(doc, past).filter(([a, b]) => a.z === -1 && b.z === -1)
    expect(north).toHaveLength(1)
    expect(north[0][1].x).toBeCloseTo(EDGE, 3)
  })
})

describe('railingParts', () => {
  const posts = (length: number) => railingParts([[at(0, 0), at(length, 0)]]).posts.map((p) => Number(p.at.x.toFixed(3)))

  it('stands a post at each end of a run and at most 1.2 m apart', () => {
    expect(posts(1)).toEqual([0, 1])
    expect(posts(2.4)).toEqual([0, 1.2, 2.4])
    expect(posts(4)).toEqual([0, 1, 2, 3, 4])
    expect(posts(2.5)).toEqual([0, 0.833, 1.667, 2.5])
  })

  it('shares the post where two runs meet', () => {
    expect(railingParts(railingRuns(rect(0, 0, 1, 1), [])).posts).toHaveLength(4)
  })

  it('lays one rail along the run and a glass panel between each pair of posts', () => {
    const { rails, panels } = railingParts([[at(1, 0), at(1, 2.4)]])
    expect(rails).toHaveLength(1)
    expect(rails[0].at).toEqual(at(1, 1.2))
    // Half the rail's width past each end, so two rails close a corner.
    expect(rails[0].length).toBeCloseTo(2.4 + 0.05)
    // A turn about y that lays the bar's own x axis along +z.
    expect(rails[0].turn).toBeCloseTo(-Math.PI / 2)
    expect(panels.map((p) => p.at.z)).toEqual([expect.closeTo(0.6), expect.closeTo(1.8)])
    for (const panel of panels) expect(panel.length).toBeCloseTo(1.2 - 0.04)
  })

  it('is empty without runs', () => {
    expect(railingParts([])).toEqual({ posts: [], rails: [], panels: [] })
  })
})

describe('stairRuns (v12)', () => {
  // On house()'s 3 m ground (climb 3.2 m: 9 risers, the landing, 9 more), 0.9 m wide, climbing +x and turning right
  // (+z): the hole is x -2.5 … 0.64 and z -1.85 … 1.29, the second flight's head along z = 1.29.
  const lStair: Stair = {
    id: 'l',
    levelId: 'ground',
    at: at(-2.5, -1.4),
    dir: 0,
    width: 0.9,
    finish: { kind: 'wood', color: '#be9060' },
    kind: 'l',
    turn: 'right',
    railing: true,
  }
  const withStair = (stair: Stair) => {
    const doc = house()
    doc.stairs[stair.id] = stair
    return doc
  }

  it('rails every edge of an L hole but the one you arrive along', () => {
    const doc = withStair(lStair)
    const runs = stairRuns(doc, lStair)
    // Six edges, all inside the room upstairs, less the arrival.
    expect(runs).toHaveLength(5)
    const [[p, q]] = stairArrival(lStair, 3.2)
    expect(p.z).toBeCloseTo(1.29)
    expect(q.z).toBeCloseTo(1.29)
    expect(runs.some(([a, b]) => Math.abs(a.z - 1.29) < 1e-6 && Math.abs(b.z - 1.29) < 1e-6)).toBe(false)
  })

  it('v55: leaves the arrival free where it is a part of a longer edge: a half turn, its well taken in', () => {
    const { kind: _kind, turn: _turn, ...rest } = lStair
    void [_kind, _turn]
    // The hole's edge at the foot, x = -1.6: the first flight, 0.1 m of well and the second flight's head, z -0.45 … 0.45.
    const half: Stair = { ...rest, at: at(-1.6, -1), bends: [{ steps: 9, turn: 'right', half: true }] }
    const along = stairRuns(withStair(half), half).filter(([a, b]) => Math.abs(a.x + 1.6) < 1e-6 && Math.abs(b.x + 1.6) < 1e-6)
    expect(along).toHaveLength(1)
    const zs = [along[0][0].z, along[0][1].z].sort((p, q) => p - q)
    expect(zs[0]).toBeCloseTo(-1.45)
    expect(zs[1]).toBeCloseTo(-0.45)
  })

  it('has none for a stair saved before v12, or switched off, or with no level above', () => {
    const old: Stair = { ...lStair }
    delete old.railing
    expect(stairRuns(withStair(old), old)).toEqual([])
    expect(stairRuns(withStair({ ...lStair, railing: false }), { ...lStair, railing: false })).toEqual([])
    const upper = { ...lStair, levelId: 'l1' }
    expect(stairRuns(withStair(upper), upper)).toEqual([])
  })

  it('v55: goes with a stair an arrow holds: its hole as stored leaves no gap in the railing it has as held', () => {
    const held: Stair = { ...lStair, at: at(-2.2, -1.2) }
    expect(stairRuns(withStair(lStair), held)).toEqual(stairRuns(withStair(held), held))
  })

  it('stands none along a wall upstairs, as a void railing', () => {
    // A wall upstairs along the hole's foot edge, x = -2.5.
    const doc = addWall(withStair(lStair), 'up', 'l1', at(-2.5, -2), at(-2.5, 2))
    const runs = stairRuns(doc, lStair)
    expect(runs).toHaveLength(4)
    expect(runs.some(([a, b]) => a.x === -2.5 && b.x === -2.5)).toBe(false)
  })

  it('rails a spiral round its circle, but not along its last tread', () => {
    const spiral: Stair = { ...lStair, id: 'sp', kind: 'spiral', at: at(0, 0) }
    // 24 sides, less the two of the last tread.
    expect(stairRuns(withStair(spiral), spiral)).toHaveLength(22)
  })
})

describe('stairRuns: a stair standing on the hole (v25 V25)', () => {
  // Two U stairs stacked as in the Optical Glass House: climbing -x from (-0.35, -3.85), turning left, 0.9 m wide. The
  // ground one's hole on 'one' is x -3.77 … -0.35, z -4.3 … -2.5 (table x 7.73 … 11.15, z 0.15 … 1.95).
  const u = (id: string, levelId: string): Stair => ({
    id,
    levelId,
    at: at(-0.35, -3.85),
    dir: 2,
    width: 0.9,
    finish: { kind: 'wood', color: '#be9060' },
    kind: 'u',
    turn: 'left',
    railing: true,
  })
  const lower = u('lower', 'ground')
  const upper = u('upper', 'one')
  /** Three levels, each with one room round both stairs; 'one' is `height` tall, so the upper stair climbs height + 0.2. */
  function stacked(height: number, withUpper = true): HouseDoc {
    const doc = house()
    doc.walls = {}
    doc.levels = [
      { id: 'ground', height: 3.3 },
      { id: 'one', height },
      { id: 'two', height: 3.9 },
    ]
    const room = rect(-6, -6, 2, 0)
    for (const levelId of ['ground', 'one', 'two']) room.forEach((a, i) => addWall(doc, `${levelId}-${i}`, levelId, a, room[(i + 1) % room.length]))
    doc.stairs.lower = lower
    if (withUpper) doc.stairs.upper = upper
    return doc
  }

  /** The runs in the house's table coordinates (x + 11.5, z + 4.45), as in the Optical Glass House's table. */
  const table = (runs: Run[]) => runs.map(([a, b]) => [a.x + 11.5, a.z + 4.45, b.x + 11.5, b.z + 4.45])
  const expectRuns = (runs: Run[], want: number[][]) => {
    const got = table(runs)
    expect(got).toHaveLength(want.length)
    got.forEach((run, i) => run.forEach((v, j) => expect(Math.abs(v - want[i][j])).toBeLessThan(0.01)))
  }
  // With nothing upstairs: three edges and the foot side's first half (x 11.15, z 0.15 … 1.05); its other half
  // (z 1.05 … 1.95) is where one arrives, so it has none.
  const alone = [
    [7.73, 0.15, 7.73, 1.95],
    [7.73, 1.95, 11.15, 1.95],
    [11.15, 1.05, 11.15, 0.15],
    [11.15, 0.15, 7.73, 0.15],
  ]

  it('with no stair upstairs keeps every run it had before', () => {
    expectRuns(stairRuns(stacked(3.3, false), lower), alone)
  })

  it('leaves out only the stretch along the upper stair\'s foot (as in the Optical Glass House, railing on)', () => {
    // The upper stair's foot is x 11.15, z 0.15 … 1.05: that stretch goes. The rest of the x 11.15 side is the arrival,
    // which had none; the sides at x 7.73, z 1.95 and z 0.15 keep their runs, though they lie on its outline.
    expectRuns(stairRuns(stacked(3.3), lower), [
      [7.73, 0.15, 7.73, 1.95],
      [7.73, 1.95, 11.15, 1.95],
      [11.15, 0.15, 7.73, 0.15],
    ])
    // A 3.0 m 'one' gives a shorter stair above with the same foot: the same runs.
    expectRuns(stairRuns(stacked(3), lower), table(stairRuns(stacked(3.3), lower)))
  })

  it('changes nothing for a stair upstairs whose foot is not on the hole\'s edge, even standing over the hole', () => {
    const doc = stacked(3.3)
    doc.stairs.upper = { ...upper, at: at(1, -3.85) }
    expectRuns(stairRuns(doc, lower), alone)
    doc.stairs.upper = { ...upper, at: at(-0.35, -3.6) }
    // Moved 0.25 m along the edge: its foot (z 0.4 … 1.3) takes that stretch, and the foot side's run keeps z 0.15 … 0.4.
    expectRuns(stairRuns(doc, lower), [alone[0], alone[1], [11.15, 0.4, 11.15, 0.15], alone[3]])
  })

  it('ignores a hidden stair above, and leaves the upper stair\'s own runs alone', () => {
    const doc = stacked(3.3)
    doc.stairs.upper = { ...upper, hidden: true }
    expect(stairRuns(doc, lower)).toEqual(stairRuns(stacked(3.3, false), lower))
    // Nothing stands on the upper stair's hole on 'two', so it keeps its railing.
    expect(stairRuns(stacked(3.3), upper).length).toBeGreaterThan(0)
  })
})

describe('stairRuns: a spiral standing on the hole (v26, V25 for a spiral)', () => {
  // A straight stair on the ground climbing +x from (-4, -3), 0.9 m wide: its hole on 'one' is z -3.45 … -2.55 from x -4.
  const lower: Stair = { id: 'lower', levelId: 'ground', at: at(-4, -3), dir: 0, width: 0.9, finish: { kind: 'wood', color: '#be9060' }, kind: 'straight', railing: true }
  // A spiral on 'one', its post at (-3, -1.9) and its first tread pointing -z (dir 3): 0.1 … 1.0 m from the post,
  // 15 degrees either side, so it reaches over the hole's edge z = -2.55, 0.65 m from the post.
  const spiral: Stair = { id: 'spiral', levelId: 'one', at: at(-3, -1.9), dir: 3, width: 0.9, finish: { kind: 'wood', color: '#be9060' }, kind: 'spiral', railing: true }
  function doc(upper: Stair | null): HouseDoc {
    const d = house()
    d.walls = {}
    d.levels = [
      { id: 'ground', height: 3 },
      { id: 'one', height: 3 },
      { id: 'two', height: 3 },
    ]
    const room = rect(-6, -6, 2, 0)
    for (const levelId of ['ground', 'one', 'two']) room.forEach((a, i) => addWall(d, `${levelId}-${i}`, levelId, a, room[(i + 1) % room.length]))
    d.stairs.lower = lower
    if (upper) d.stairs[upper.id] = upper
    return d
  }
  /** The runs along the hole's edge z = -2.55, as [from x, to x], west to east. */
  const edge = (runs: Run[]) =>
    runs
      .filter(([a, b]) => Math.abs(a.z + 2.55) < 1e-6 && Math.abs(b.z + 2.55) < 1e-6)
      .map(([a, b]) => [Math.min(a.x, b.x), Math.max(a.x, b.x)])
      .sort((p, q) => p[0] - q[0])

  it("leaves out the stretch of the hole's edge under the spiral's first tread, and keeps the rest", () => {
    const alone = stairRuns(doc(null), lower)
    const [whole] = edge(alone)
    expect(whole[0]).toBeCloseTo(-4, 6)
    const runs = stairRuns(doc(spiral), lower)
    const half = 0.65 * Math.tan(Math.PI / 12)
    const parts = edge(runs)
    expect(parts).toHaveLength(2)
    expect(parts[0][0]).toBeCloseTo(whole[0], 6)
    expect(parts[0][1]).toBeCloseTo(-3 - half, 4)
    expect(parts[1][0]).toBeCloseTo(-3 + half, 4)
    expect(parts[1][1]).toBeCloseTo(whole[1], 6)
    // The other edges keep their runs.
    expect(runs.length).toBe(alone.length + 1)
  })

  it('changes nothing for a spiral whose first tread is clear of the edge, or a hidden one', () => {
    const alone = stairRuns(doc(null), lower)
    // Turned to point +z, its first tread reaches away from the hole.
    expect(stairRuns(doc({ ...spiral, dir: 1 }), lower)).toEqual(alone)
    expect(stairRuns(doc({ ...spiral, hidden: true }), lower)).toEqual(alone)
  })
})
