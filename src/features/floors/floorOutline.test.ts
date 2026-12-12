// v19 (SPEC rule 6): a floor's curved edges, read through one helper, bent as a roof's are and held to the lot.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { distance } from '../../core/geometry'
import { builtReach, minLot } from '../../core/minLot'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { moveNode } from '../roofs/handles'
import { curveBounds } from '../walls/arc'
import { drawnOutline, flushOutline } from './flush'
import { bendFloorEdge, curvesOnLot, floorEdgeBounds, floorOutline, lotBulge, moveFloorNode, withFloorBulges, FLOOR_CROSSES } from './floorOutline'
import { pitsOf } from './groundPits'

const SQUARE: Vec2[] = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
]

const floor = (nodes: Vec2[], bulges?: number[]): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: nodes.map((p) => ({ ...p })),
  ...(bulges ? { bulges } : {}),
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
})

const LOT24 = { lot: { w: 24, d: 24 } }
const LOT10 = { lot: { w: 10, d: 10 } }

describe('floorOutline', () => {
  it('is the nodes themselves, the same array, when no edge is bent', () => {
    const straight = floor(SQUARE)
    expect(floorOutline(straight)).toBe(straight.nodes)
    const zeros = floor(SQUARE, [0, 0, 0, 0])
    expect(floorOutline(zeros)).toBe(zeros.nodes)
  })

  it('turns a bulge into points on its arc', () => {
    // Edge 0 runs +x along z = -2; a positive bulge bows to its left, out of the square, to z = -3.
    const ring = floorOutline(floor(SQUARE, [1, 0, 0, 0]))
    expect(ring.length).toBeGreaterThan(SQUARE.length)
    for (const node of SQUARE) expect(ring.some((p) => distance(p, node) < 1e-9)).toBe(true)
    // The circle through (-2, -2), (2, -2) and (0, -3): centre (0, -0.5), radius 2.5.
    const arc = ring.filter((p) => p.z < -2 - 1e-9)
    expect(arc.length).toBeGreaterThan(2)
    for (const p of arc) expect(distance(p, { x: 0, z: -0.5 })).toBeCloseTo(2.5, 6)
    // Sampled as a wall is: the lowest sample lies within a millimetre of the arc's extreme.
    expect(Math.min(...ring.map((p) => p.z))).toBeCloseTo(-3, 2)
  })

  it('a quarter arc of radius 2 is a sagitta of 0.5858', () => {
    const quarter = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }]
    // Edge 2 runs from (2, 2) back to (0, 0); bowed to its left, out of the triangle, it is a quarter circle about (2, 0).
    const sagitta = 2 - Math.SQRT2
    expect(sagitta).toBeCloseTo(0.5858, 4)
    const ring = floorOutline(floor(quarter, [0, 0, sagitta]))
    const arc = ring.filter((p) => p.z > p.x + 1e-9)
    expect(arc.length).toBeGreaterThan(2)
    for (const p of arc) expect(distance(p, { x: 2, z: 0 })).toBeCloseTo(2, 6)
  })
})

describe('bending a floor edge', () => {
  it('sets that edge\'s bulge, and straightening it drops the field', () => {
    const bent = bendFloorEdge(floor(SQUARE), 0, 1, LOT24)
    if (typeof bent === 'string') throw new Error(bent)
    expect(bent.bulges).toEqual([1, 0, 0, 0])
    const straight = bendFloorEdge(bent, 0, 0, LOT24)
    if (typeof straight === 'string') throw new Error(straight)
    expect(straight).not.toHaveProperty('bulges')
    expect(straight.nodes).toEqual(SQUARE)
  })

  it('is refused when the curve crosses the outline', () => {
    const thin = floor([
      { x: -2, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 0.5 },
      { x: -2, z: 0.5 },
    ])
    // Bowed in (to the right of edge 0, +z) past the far side at z = 0.5.
    expect(bendFloorEdge(thin, 0, -1.5, LOT24)).toBe(FLOOR_CROSSES)
    expect(typeof bendFloorEdge(thin, 0, -0.3, LOT24)).not.toBe('string')
  })

  it('is held so the curve, not just its ends, stays on the lot', () => {
    // A pool against the lot's -z side (10 x 10: z down to -5); bent out by 2 m its arc would reach z = -6.
    const pool = floor([
      { x: -2, z: -4 },
      { x: 2, z: -4 },
      { x: 2, z: 0 },
      { x: -2, z: 0 },
    ])
    const bent = bendFloorEdge(pool, 0, 2, LOT10)
    if (typeof bent === 'string') throw new Error(bent)
    expect(bent.bulges?.[0]).toBeCloseTo(1, 5)
    expect(curveBounds({ a: pool.nodes[0], b: pool.nodes[1], bulge: bent.bulges![0] }).minZ).toBeGreaterThanOrEqual(-5 - 1e-6)
    expect(curvesOnLot(LOT10, bent)).toBe(true)
    // Bent inwards, the lot does not limit it.
    expect(lotBulge(LOT10, pool.nodes[0], pool.nodes[1], -1.5)).toBe(-1.5)
  })
})

describe('moving a point of a curved floor', () => {
  it('keeps the bulges as a roof does: its two edges held to half their new chord', () => {
    const curved = floor(SQUARE, [1.9, 0.5, 0, -0.3])
    const roof = { nodes: curved.nodes, bulges: [1.9, 0.5, 0, -0.3] } as RoofShape
    const to = { x: 0, z: -2 }
    const moved = moveFloorNode(curved, 1, to, LOT24)
    expect(moved.nodes).toEqual(moveNode(roof, 1, to).nodes)
    expect(moved.bulges).toEqual(moveNode(roof, 1, to).bulges)
    expect(moved.bulges?.[0]).toBe(1)
  })

  it('leaves a straight floor straight', () => {
    const moved = moveFloorNode(floor(SQUARE), 2, { x: 3, z: 3 }, LOT24)
    expect(moved).not.toHaveProperty('bulges')
    expect(moved.nodes[2]).toEqual({ x: 3, z: 3 })
  })
})

describe('the smallest lot', () => {
  it('counts a floor\'s bent edge by its curve', () => {
    const doc = emptyDoc()
    doc.floors.f = floor([
      { x: -2, z: -4 },
      { x: 2, z: -4 },
      { x: 2, z: 0 },
      { x: -2, z: 0 },
    ])
    expect(builtReach(doc).z).toBe(4)
    doc.floors.f = withFloorBulges(doc.floors.f, [2, 0, 0, 0])
    expect(builtReach(doc).z).toBeCloseTo(6, 9)
    expect(minLot(doc).d).toBe(12)
  })
})

describe('old houses', () => {
  it('draw every floor from exactly the outline they had: nodes, flush outline, pits and lot reach', () => {
    // v19 is new and holds bent floor edges (SPEC v19 rule 6); it is not an old house, and its own tests are in dev/v19House.test.
    for (const [name, doc] of Object.entries(referenceHouses()).filter(([name]) => name !== 'v19') as [string, HouseDoc][]) {
      for (const f of Object.values(doc.floors)) {
        expect(floorOutline(f), name).toBe(f.nodes)
        expect(drawnOutline(doc, f), name).toEqual(flushOutline(doc, f.levelId, f.nodes))
        const xs = f.nodes.map((p) => p.x)
        const zs = f.nodes.map((p) => p.z)
        const boxes = floorEdgeBounds(f)
        expect(Math.min(...boxes.map((b) => b.minX)), name).toBe(Math.min(...xs))
        expect(Math.max(...boxes.map((b) => b.maxX)), name).toBe(Math.max(...xs))
        expect(Math.min(...boxes.map((b) => b.minZ)), name).toBe(Math.min(...zs))
        expect(Math.max(...boxes.map((b) => b.maxZ)), name).toBe(Math.max(...zs))
      }
      const before = Object.values(doc.floors)
        .filter((f) => f.levelId === 'ground' && f.height < 0)
        .map((f) => ({ outline: flushOutline(doc, f.levelId, f.nodes), depth: f.height }))
      expect(pitsOf(doc), name).toEqual(before)
    }
  })
})
