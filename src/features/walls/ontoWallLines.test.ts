// v42 phase 5 (SPEC v42 O1): an older save's edges that run along a wall move onto its line, whole.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { docText, parseDoc } from '../../core/save'
import type { FloorShape, HouseDoc, Railing, RoofShape, Vec2, Void, Wall } from '../../core/types'
import { arcLength, pointAt } from './arc'
import { pointsOntoWallLines } from './ontoWallLines'
import { at, wall } from './testDocs'

const thick = (id: string, ends: [number, number, number, number], thickness: number, levelId = 'ground'): Wall => ({ ...wall(id, ends), thickness, levelId })
const floor = (nodes: Vec2[], levelId = 'ground', bulges?: number[]): FloorShape => ({ id: 'f', levelId, nodes, ...(bulges ? { bulges } : {}) }) as FloorShape
const nodesOf = (doc: HouseDoc) => doc.floors.f.nodes
const copy = (points: Vec2[]) => points.map((p) => ({ ...p }))
/** To a nanometre, −0 as 0: a foot worked out from another point of the line carries float noise. */
const round = (points: readonly Vec2[]) => points.map((p) => at(+p.x.toFixed(9) + 0, +p.z.toFixed(9) + 0))

/** Three levels: ground, 1 and 2. */
function stacked(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [doc.levels[0], { ...doc.levels[0], id: 'l1' }, { ...doc.levels[0], id: 'l2' }]
  return doc
}

describe('which edges move (O1)', () => {
  it('an edge exactly its reach off its line moves, though in floats it reads a hair over', () => {
    // 1.1 − 1.0 and 7 − 6.925 are each a little over the half thickness.
    const doc = emptyDoc()
    doc.walls.a = thick('a', [1, -5, 1, 5], 0.2)
    doc.walls.b = thick('b', [7, -5, 7, 5], 0.15)
    doc.floors.f = floor([at(1.1, -2), at(6.925, -2), at(6.925, 2), at(1.1, 2)])
    expect(pointsOntoWallLines(doc)).toHaveLength(4)
    expect(nodesOf(doc)).toEqual([at(1, -2), at(7, -2), at(7, 2), at(1, 2)])
  })

  it('the reach is half the wall, but at least 10 cm: a 15 cm wall catches 10 cm off, not beyond', () => {
    const doc = emptyDoc()
    doc.walls.a = thick('a', [0, -5, 0, 5], 0.15)
    // Past the 15 cm wall's face, within 10 cm of its line.
    doc.floors.f = floor([at(0.1, -2), at(3, -2), at(3, 2), at(0.1, 2)])
    expect(pointsOntoWallLines(doc)).toHaveLength(2)
    doc.floors.f = floor([at(0.1001, -2), at(3, -2), at(3, 2), at(0.1001, 2)])
    expect(pointsOntoWallLines(doc)).toEqual([])
  })

  it('a wall thicker than 20 cm reaches half its thickness', () => {
    const doc = emptyDoc()
    doc.walls.a = thick('a', [0.3, -5, 0.3, 5], 0.3)
    // 0.45 − 0.3 is a hair over 0.15 in floats.
    doc.floors.f = floor([at(0.45, -2), at(3, -2), at(3, 2), at(0.45, 2)])
    expect(pointsOntoWallLines(doc)).toHaveLength(2)
    doc.floors.f = floor([at(0.4501, -2), at(3, -2), at(3, 2), at(0.4501, 2)])
    expect(pointsOntoWallLines(doc)).toEqual([])
  })

  it('an edge with one end out of reach stays as it is: points never move one by one', () => {
    const doc = emptyDoc()
    doc.walls.x = thick('x', [11, -11, 11, -5], 0.15)
    // 5 cm off at z −5, 15 cm off at z −11: moving only the near end would tilt it further.
    doc.floors.f = floor([at(11.05, -5), at(11.15, -11), at(5, -11), at(5, -5)])
    expect(pointsOntoWallLines(doc)).toEqual([])
  })

  it('a point none of whose edges runs along a wall stays, however near a line it is', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [0, -5, 0, 5], 0.2)
    doc.floors.f = floor([at(0.05, 0), at(3, -2), at(3, 2)])
    expect(pointsOntoWallLines(doc)).toEqual([])
  })

  it('a corner goes to where its two edges’ lines cross', () => {
    const doc = emptyDoc()
    doc.walls.x = thick('x', [6, -4, 6, 1], 0.2)
    doc.walls.z = thick('z', [6, 1, 0, 1], 0.2)
    doc.floors.f = floor([at(6.1, 1.1), at(0, 1.1), at(0, -4), at(6.1, -4)])
    pointsOntoWallLines(doc)
    expect(nodesOf(doc)).toEqual([at(6, 1), at(0, 1), at(0, -4), at(6, -4)])
  })

  it('an edge along two walls end to end moves whole, and its corner past their end goes to the crossing', () => {
    const doc = emptyDoc()
    doc.walls.e = thick('e', [11, -11, 5, -11], 0.15)
    doc.walls.w = thick('w', [5, -11, -0.1, -11], 0.15)
    doc.walls.x = thick('x', [11, -5, 11, -11], 0.15)
    doc.floors.f = floor([at(11.05, -11.05), at(-0.1, -11.05), at(-0.1, -5), at(11.05, -5)])
    pointsOntoWallLines(doc)
    expect(round(nodesOf(doc))).toEqual([at(11, -11), at(-0.1, -11), at(-0.1, -5), at(11, -5)])
  })

  it('an edge beside a wall for part of its length moves whole; one only beyond its end stays', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [-8, 4, -2, 4], 0.2)
    doc.floors.f = floor([at(-6, 4.05), at(1, 4.05), at(1, 6), at(-6, 6)])
    doc.railings.r = { id: 'r', levelId: 'ground', nodes: [at(-1.9, 4.05), at(1, 4.05)] } as Railing
    pointsOntoWallLines(doc)
    expect(nodesOf(doc).slice(0, 2)).toEqual([at(-6, 4), at(1, 4)])
    expect(doc.railings.r.nodes).toEqual([at(-1.9, 4.05), at(1, 4.05)])
  })

  it('a curved edge along a curved wall moves onto its circle and takes its bow', () => {
    const doc = emptyDoc()
    // A quarter circle of radius 2 round the origin, from +x to +z, bowing away from the centre.
    doc.walls.c = { ...thick('c', [2, 0, 0, 2], 0.2), bulge: 2 * (1 - Math.SQRT1_2) }
    doc.floors.f = floor([at(2.05, 0), at(0, 2.05), at(0, 0)], 'ground', [2.05 * (1 - Math.SQRT1_2), 0, 0])
    pointsOntoWallLines(doc)
    const [a, b] = nodesOf(doc)
    expect(round([a, b])).toEqual([at(2, 0), at(0, 2)])
    const edge = { a, b, bulge: doc.floors.f.bulges![0] }
    const middle = pointAt(edge, arcLength(edge) / 2)
    expect(Math.hypot(middle.x, middle.z)).toBeCloseTo(2, 9)
  })

  it('a round void round a half-circle wall, centred on it, moves onto its circle and stays round', () => {
    const doc = stacked()
    doc.walls.c = { ...thick('c', [-3, 0, 3, 0], 0.15, 'l1'), bulge: 3 }
    doc.voids.v = roundVoid([at(-3.05, 0), at(3.05, 0)], [3.05, 3.05])
    pointsOntoWallLines(doc)
    expect(round(doc.voids.v.nodes)).toEqual([at(-3, 0), at(3, 0)])
    expect(doc.voids.v.bulges!.map((b) => +b.toFixed(9))).toEqual([3, 3])
    expect(parseDoc(docText(doc))).not.toBeInstanceOf(Error)
  })

  it('walls on the level itself and the levels just below and above count; two levels away does not', () => {
    for (const [wallLevel, partLevel, moves] of [
      ['ground', 'l1', true],
      ['l2', 'l1', true],
      ['l1', 'l1', true],
      ['ground', 'l2', false],
    ] as const) {
      const doc = stacked()
      doc.walls.w = thick('w', [0, -5, 0, 5], 0.15, wallLevel)
      doc.floors.f = floor([at(0.05, -1), at(3, -1), at(3, 1), at(0.05, 1)], partLevel)
      expect(pointsOntoWallLines(doc).length, `${wallLevel} under ${partLevel}`).toBe(moves ? 2 : 0)
    }
  })

  it('a wall over a wall counts once: an edge beside both goes to their line, and to a corner with a third', () => {
    const doc = stacked()
    doc.walls.g = thick('g', [0, 0, 5, 0], 0.15, 'ground')
    doc.walls.u = thick('u', [0, 0, 5, 0], 0.15, 'l1')
    doc.walls.x = thick('x', [5, 0, 5, 5], 0.15, 'l1')
    doc.floors.f = floor([at(2, 0.05), at(5.05, 0.05), at(5.05, 3), at(2, 3)], 'l1')
    pointsOntoWallLines(doc)
    expect(nodesOf(doc)).toEqual([at(2, 0), at(5, 0), at(5, 3), at(2, 3)])
  })

  it('of two walls an edge runs along, it goes onto the nearer', () => {
    const doc = emptyDoc()
    doc.walls.a = thick('a', [0, 0, 10, 0], 0.2)
    // 0.01 off parallel, under CROSS_TURN.
    doc.walls.b = thick('b', [0, 0.05, 10, 0.15], 0.2)
    doc.floors.f = floor([at(4, 0.06), at(6, 0.06), at(6, 3), at(4, 3)])
    pointsOntoWallLines(doc)
    for (const p of nodesOf(doc).slice(0, 2)) expect(Math.abs(p.z - (0.05 + 0.01 * p.x)) / Math.hypot(1, 0.01)).toBeLessThan(1e-9)
  })

  it('edges already on a line move nothing and are not counted', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [0, 0, 4, 0], 0.15)
    doc.floors.f = floor([at(0, 0), at(4, 0), at(4, 3)])
    expect(pointsOntoWallLines(doc)).toEqual([])
  })

  it('voids, roofs and railings move too, and each moved point is listed', () => {
    const doc = stacked()
    doc.walls.w = thick('w', [0, -5, 0, 5], 0.15, 'l1')
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: [at(0.05, 0), at(2, 0), at(2, 2), at(0.05, 2)] } as Void
    doc.roofs.t = { id: 't', levelId: 'l1', nodes: [at(-0.05, 0), at(-0.05, 2), at(-3, 2), at(-3, 0)] } as RoofShape
    doc.railings.r = { id: 'r', levelId: 'l1', nodes: [at(0.075, 1), at(0.075, 3)] } as Railing
    expect(pointsOntoWallLines(doc)).toEqual([
      { kind: 'voids', id: 'v', index: 0, from: at(0.05, 0), to: at(0, 0) },
      { kind: 'voids', id: 'v', index: 3, from: at(0.05, 2), to: at(0, 2) },
      { kind: 'roofs', id: 't', index: 0, from: at(-0.05, 0), to: at(0, 0) },
      { kind: 'roofs', id: 't', index: 1, from: at(-0.05, 2), to: at(0, 2) },
      { kind: 'railings', id: 'r', index: 0, from: at(0.075, 1), to: at(0, 1) },
      { kind: 'railings', id: 'r', index: 1, from: at(0.075, 3), to: at(0, 3) },
    ])
  })
})

/** A round void on level 1: two points joined by two curved edges. */
const roundVoid = (nodes: Vec2[], bulges: number[]): Void => ({ id: 'v', levelId: 'l1', nodes, bulges, railing: false, railingFinish: DEFAULT_FINISH.steel() }) as Void

describe('a part the move would spoil keeps its points (O1)', () => {
  it('a round void off-centre on a half-circle wall: its curved edge would pass a half circle, so it keeps its points (review)', () => {
    const doc = stacked()
    doc.walls.c = { ...thick('c', [-3, 0, 3, 0], 0.15, 'l1'), bulge: 3 }
    const before = [at(-2.97, 0.02), at(3.03, 0.02)]
    doc.voids.v = roundVoid(copy(before), [3, 3])
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect([doc.voids.v.nodes, doc.voids.v.bulges]).toEqual([before, [3, 3]])
    expect(parseDoc(docText(doc))).not.toBeInstanceOf(Error)
  })

  it('a floor whose half-circle edge sits 2 cm off a half-circle wall keeps its points, never bowing into itself (review)', () => {
    const doc = emptyDoc()
    doc.walls.c = { ...thick('c', [-3, 0, 3, 0], 0.15), bulge: 3 }
    const before = [at(-3, 0.02), at(3, 0.02), at(3, 5), at(-3, 5)]
    doc.floors.f = floor(copy(before), 'ground', [3, 0, 0, 0])
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect([nodesOf(doc), doc.floors.f.bulges]).toEqual([before, [3, 0, 0, 0]])
  })

  it('two points that would land on one another', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [0, -5, 0, 5], 0.2)
    // A sliver either side of the line: both long edges would land on it.
    const before = [at(0.05, 0), at(0.05, 3), at(-0.05, 3), at(-0.05, 0)]
    doc.floors.f = floor(copy(before))
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect(nodesOf(doc)).toEqual(before)
  })

  it('an outline that would cross itself', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [0, -5, 0, 5], 0.2)
    // A C shape whose back and whose inner edge lie either side of the line: moved, they would overlap.
    const before = [at(-0.09, -2), at(-0.09, 2), at(3, 2), at(3, 1), at(0.09, 1), at(0.09, -1), at(3, -1), at(3, -2)]
    doc.floors.f = floor(copy(before))
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect(nodesOf(doc)).toEqual(before)
  })

  it("a corner between two parallel walls a step apart has nowhere to go", () => {
    const doc = emptyDoc()
    doc.walls.a = thick('a', [0, 0, 5, 0], 0.2)
    doc.walls.b = thick('b', [5, 0.1, 10, 0.1], 0.2)
    const before = [at(1, 0.04), at(5, 0.04), at(9, 0.04), at(9, 3), at(1, 3)]
    doc.floors.f = floor(copy(before))
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect(nodesOf(doc)).toEqual(before)
  })

  it('a point already on a wall’s line never leaves it: with nowhere else to go, the part keeps its points', () => {
    const doc = emptyDoc()
    doc.walls.s = thick('s', [0, -3, 0, 3], 0.15)
    // A short arc of a circle round (−2.03, 0) of radius 2, its middle 3 cm short of x = 0: the circle never meets it.
    const c = { x: -2.03, z: 0 }
    const on = (deg: number) => at(c.x + 2 * Math.cos((deg * Math.PI) / 180), c.z + 2 * Math.sin((deg * Math.PI) / 180))
    doc.walls.c = { ...thick('c', [on(-30).x, on(-30).z, on(30).x, on(30).z], 0.15), bulge: 2 - Math.sqrt(3) }
    const q = at(c.x + 2 * Math.cos((-25 * Math.PI) / 180), c.z + 2 * Math.sin((-25 * Math.PI) / 180))
    const before = [at(2, 1), at(0, 0), q]
    doc.floors.f = floor(copy(before))
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect(nodesOf(doc)).toEqual(before)
  })

  it('a railing with two points that would be one', () => {
    const doc = emptyDoc()
    doc.walls.w = thick('w', [0, 0, 6, 0], 0.2)
    const before = [at(0, 0.05), at(2, 0.05), at(2, -0.05), at(4, -0.05)]
    doc.railings.r = { id: 'r', levelId: 'ground', nodes: copy(before) } as Railing
    expect(pointsOntoWallLines(doc)).toEqual([])
    expect(doc.railings.r.nodes).toEqual(before)
  })
})
