// Where a void's railing runs, and the posts, rail and glass it is made of.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Void, Wall } from '../../core/types'
import { railingParts, railingRuns, voidRuns } from './railing'
import { addWall, at, house, rect } from './testDocs'

const wall = (x1: number, z1: number, x2: number, z2: number, bulge = 0): Wall => ({
  id: `${x1},${z1},${x2},${z2}`,
  levelId: 'l1',
  a: at(x1, z1),
  b: at(x2, z2),
  bulge,
  paint: { left: 'chalk', right: 'chalk' },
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
  const half: Void = { id: 'v', levelId: 'l1', nodes: rect(0, -2, 3, 2), railing: true }
  const edges = (doc: HouseDoc, shape = half) => voidRuns(doc, shape)

  it('rails only the open edge of a void that covers half a room', () => {
    expect(edges(house())).toEqual([[at(0, 2), at(0, -2)]])
  })

  it('has none while the railing is off', () => {
    expect(edges(house(), { ...half, railing: false })).toEqual([])
  })

  it("ignores walls of other levels, and counts a tall wall rising from below", () => {
    const doc = emptyDoc()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    addWall(doc, 'low', 'ground', at(0, -2), at(0, 2))
    expect(edges(doc)).toHaveLength(4)
    doc.walls.low.heightTo = 'l1'
    expect(edges(doc)).toHaveLength(3)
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
