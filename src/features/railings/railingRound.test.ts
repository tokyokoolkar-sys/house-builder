// v46 (SPEC v46 rule 24): railings on a part that rounds follow its rounded edge: "Railing on free edges" lays its runs
// on it, a linked railing takes its edge's stretch of it (meeting the next edge's halfway round the arc), and a flat
// roof's parapet line rounds alongside the slab's rim, sharing its arcs' centres.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { parapetEdgeIn, parapetLineIn } from '../../core/parapets'
import type { FloorShape, RoofShape, Vec2 } from '../../core/types'
import { drawnOutline } from '../floors/flush'
import { flatRoofOutline } from '../roofs/surface'
import { newRoof } from '../roofs/room'
import { docWith, type Ends } from '../walls/testDocs'
import { alongEdge } from './railingFollow'
import { freeEdgeRailings } from './railingPlace'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const HALF = WALL_THICKNESS / 2
const BOX: Record<string, Ends> = { n: [0, 0, 6, 0], e: [6, 0, 6, 6], s: [6, 6, 0, 6], w: [0, 6, 0, 0] }
const platform = (extra: Partial<FloorShape> = {}): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: rect(0, 0, 4, 4),
  finish: DEFAULT_FINISH.floor('paving'),
  height: 1.2,
  sideFinish: DEFAULT_FINISH.wall(),
  smoothBlend: true,
  roundness: 1,
  ...extra,
})
const flatRoof = (extra: Partial<RoofShape> = {}): RoofShape => ({
  ...newRoof('r', { nodes: rect(0, 0, 6, 6), bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 }),
  smoothBlend: true,
  roundness: 1,
  ...extra,
})
let made = 0
const newId = () => `n${made++}`
function offRing(p: Vec2, ring: readonly Vec2[]): number {
  let best = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f))
  })
  return best
}

describe('railings on a rounded edge (SPEC v46 rule 24)', () => {
  it('"Railing on free edges" lays a rounded floor\'s railing on its rounded edge', () => {
    const doc = docWith({})
    doc.floors.f = platform()
    const outline = drawnOutline(doc, doc.floors.f)
    const [railing] = freeEdgeRailings(doc, { kind: 'floor', id: 'f' }, newId)
    expect(railing.nodes.length).toBeGreaterThan(20)
    for (const p of railing.nodes) expect(offRing(p, outline)).toBeLessThan(1e-9)
  })

  it('a railing linked to an edge runs from halfway round one corner\'s arc to halfway round the next', () => {
    const doc = docWith({})
    doc.floors.f = platform()
    const at = alongEdge(doc, { kind: 'floor', id: 'f', edge: 0 })!
    const ends = [at.nodes[0], at.nodes[at.nodes.length - 1]].sort((a, b) => a.x - b.x)
    const k = 1 - Math.SQRT1_2
    expect(ends[0].x).toBeCloseTo(k, 3)
    expect(ends[0].z).toBeCloseTo(k, 3)
    expect(ends[1].x).toBeCloseTo(4 - k, 3)
    expect(ends[1].z).toBeCloseTo(k, 3)
    // The next edge's railing starts where this one ends.
    const next = alongEdge(doc, { kind: 'floor', id: 'f', edge: 1 })!
    const meets = [next.nodes[0], next.nodes[next.nodes.length - 1]].some((p) => Math.hypot(p.x - ends[1].x, p.z - ends[1].z) < 1e-6)
    expect(meets).toBe(true)
  })

  it('with Smooth blend off, a linked railing stands where it always did', () => {
    const doc = docWith({})
    doc.floors.f = platform({ smoothBlend: undefined })
    expect(alongEdge(doc, { kind: 'floor', id: 'f', edge: 0 })!.nodes).toEqual([
      { x: 0, z: 0 },
      { x: 4, z: 0 },
    ])
  })

  it('a flat roof\'s parapet line rounds alongside its slab\'s rim, set in as far all round', () => {
    const doc = docWith(BOX)
    const roof = flatRoof()
    doc.roofs.r = roof
    const rim = flatRoofOutline(doc, roof)
    const line = parapetLineIn(doc, roof)
    expect(line.length).toBeGreaterThan(20)
    // The square edge stands half a wall in from the rim (the rim is pushed out from the walls' faces).
    expect(offRing(parapetEdgeIn(doc, roof)[1], rim)).toBeGreaterThan(HALF)
    for (const p of line) expect(offRing(p, rim)).toBeCloseTo(HALF, 3)
    const [railing] = freeEdgeRailings(doc, { kind: 'roof', id: 'r' }, newId)
    expect(railing.nodes.length).toBeGreaterThan(20)
  })

  it('a flat roof that does not round keeps its parapet edge square', () => {
    const doc = docWith(BOX)
    doc.roofs.r = flatRoof({ smoothBlend: undefined })
    expect(parapetLineIn(doc, doc.roofs.r)).toEqual(parapetEdgeIn(doc, doc.roofs.r))
  })
})
