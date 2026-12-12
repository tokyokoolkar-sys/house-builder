// Beams under a pitched roof's underside (SPEC v17 rule 6): counts, where the rafters end, and no beams when the ceiling is flat.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelTop } from '../../core/levels'
import { WALL_THICKNESS } from '../../core/constants'
import { docWith } from '../walls/testDocs'
import type { HouseDoc, RoofShape, RoofStyle } from '../../core/types'
import { beamMatrix, beamsOf, MIN_BEAM_PIECE, piecesOutside } from './beams'
import { dormerFootprints } from './dormers'
import { pointInPolygon } from '../../core/geometry'
import type { Dormer, Vec2 } from '../../core/types'
import { roofSurfaceAt } from './surface'

const nodes = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 4 },
  { x: 0, z: 4 },
]

// The outer wall faces: the drawn edges (z 0 and 4) are the wall's centre line, half a wall thickness in.
const OUTER_HALF = WALL_THICKNESS / 2
/** z is the outer face of the eave at z0 (0 or 4), or of either eave when none is given. */
const isEave = (z: number, edge?: 0 | 4): boolean => {
  const low = Math.abs(z + OUTER_HALF) < 1e-6
  const high = Math.abs(z - (4 + OUTER_HALF)) < 1e-6
  if (edge === 0) return low
  if (edge === 4) return high
  return low || high
}

function houseWith(style: RoofStyle, patch: Partial<RoofShape> = {}): HouseDoc {
  const doc = docWith({ n: [0, 0, 6, 0], e: [6, 0, 6, 4], s: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: [0, 0, 0, 0],
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0, 0, 0, 0],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } },
    ...patch,
  }
  return doc
}

const beamsFor = (doc: HouseDoc) => beamsOf(doc, doc.roofs.r)

describe('beams', () => {
  it('a 6 m gable with spacing 0.6 gives ten rafters a side and a ridge beam', () => {
    const doc = houseWith('gable')
    const beams = beamsFor(doc)
    expect(beams).toHaveLength(21)
    const rafters = beams.filter((b) => Math.abs(b.a.z - b.b.z) > 1)
    expect(rafters).toHaveLength(20)
    // Each rafter runs from an eave's outer face up to the ridge (z 2).
    expect(rafters.filter((r) => isEave(r.a.z) || isEave(r.b.z))).toHaveLength(20)
    expect(rafters.filter((r) => isEave(r.a.z, 0) || isEave(r.b.z, 0))).toHaveLength(10)
    expect(rafters.filter((r) => isEave(r.a.z, 4) || isEave(r.b.z, 4))).toHaveLength(10)
  })

  it('a rafter sits just under the underside: its eave end is at the wall top less its size', () => {
    const doc = houseWith('gable')
    const eaveBeam = beamsFor(doc).find((b) => isEave(b.a.z) || isEave(b.b.z))!
    const eave = isEave(eaveBeam.a.z) ? eaveBeam.a : eaveBeam.b
    // Read the underside where the rafter stops, the same way roofSurfaceAt reports it to the walker and Measure.
    const under = roofSurfaceAt(doc, doc.roofs.r, { x: eave.x, z: eave.z })!.under
    expect(eave.y).toBeCloseTo(under - 0.08, 6)
    expect(under).toBeGreaterThan(levelTop(doc, 'ground') - 0.01)
  })

  it('rafters stop at the wall line, not in the overhang, when the roof overhangs', () => {
    const doc = houseWith('gable', { overhangs: [0.3, 0.3, 0.3, 0.3] })
    for (const b of beamsFor(doc)) {
      for (const p of [b.a, b.b]) {
        expect(p.x).toBeGreaterThanOrEqual(-1e-6)
        expect(p.x).toBeLessThanOrEqual(6 + 1e-6)
      }
    }
    // The drawn edge is the wall's centre line; its outer face is half a wall thickness out, and that is where a rafter stops.
    const zs = beamsFor(doc).flatMap((b) => [b.a.z, b.b.z])
    expect(Math.min(...zs)).toBeCloseTo(-WALL_THICKNESS / 2, 6)
    expect(Math.max(...zs)).toBeCloseTo(4 + WALL_THICKNESS / 2, 6)
    expect(beamsFor(doc)).toHaveLength(21)
  })

  it('a shed gives one rafter per position across its high edge, and no ridge beam', () => {
    const doc = houseWith('shed', { highEdge: 0 })
    expect(beamsFor(doc)).toHaveLength(10)
  })

  it('a butterfly gives rafters on both slopes and no ridge beam', () => {
    const doc = houseWith('butterfly')
    expect(beamsFor(doc)).toHaveLength(20)
  })

  it('no beams while the ceiling is flat', () => {
    expect(beamsFor(houseWith('gable', { ceiling: 'flat' }))).toEqual([])
  })

  it('no beams on a hip', () => {
    expect(beamsFor(houseWith('hip'))).toEqual([])
  })

  it('no beams without a set of beams', () => {
    expect(beamsFor(houseWith('gable', { beams: undefined }))).toEqual([])
  })

  it('the matrix centres a beam between its ends, its length along them', () => {
    const m = beamMatrix({ a: { x: 0, y: 2, z: 0 }, b: { x: 0, y: 2, z: 3 }, size: 0.1 })
    expect(m[14]).toBeCloseTo(1.5, 6) // the centre's z
    expect(m[13]).toBeCloseTo(2, 6)
    expect(Math.hypot(m[8], m[9], m[10])).toBeCloseTo(3, 6)
  })
})
const square = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

describe('piecesOutside', () => {
  it('keeps a segment that meets no footprint whole', () => {
    const a = { x: 0, z: 0 }
    const b = { x: 6, z: 0 }
    expect(piecesOutside(a, b, [square(2, 1, 3, 2)])).toEqual([[a, b]])
  })

  it('takes a footprint out of the middle, keeping both outside pieces', () => {
    const pieces = piecesOutside({ x: 0, z: 0.5 }, { x: 6, z: 0.5 }, [square(2, 0, 3, 1)])
    expect(pieces).toHaveLength(2)
    expect(pieces[0][1].x).toBeCloseTo(2, 9)
    expect(pieces[1][0].x).toBeCloseTo(3, 9)
  })

  it('drops a piece shorter than MIN_BEAM_PIECE that a footprint leaves', () => {
    // The footprint ends 0.1 m from the end: only the long piece survives.
    const pieces = piecesOutside({ x: 0, z: 0.5 }, { x: 3, z: 0.5 }, [square(0.1, 0, 2, 1)])
    // The 0.1 m piece on the near side is dropped; the long one past the footprint stays.
    expect(pieces).toHaveLength(1)
    expect(pieces[0][0].x).toBeCloseTo(2, 9)
    expect(pieces[0][1].x).toBeCloseTo(3, 9)
    expect(MIN_BEAM_PIECE).toBe(0.2)
  })
})

/** Inside a footprint by more than a hair: a point on its edge, where a beam ends, does not count. */
function deepInside(p: Vec2, polygon: readonly Vec2[]): boolean {
  if (!pointInPolygon(p, polygon)) return false
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const d = { x: b.x - a.x, z: b.z - a.z }
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / (d.x * d.x + d.z * d.z)))
    return Math.hypot(p.x - (a.x + d.x * t), p.z - (a.z + d.z * t)) > 0.005
  })
}

describe('beams around a dormer', () => {
  // A gable's slope A runs from its eave (z 0) to the ridge (z 2); a dormer near the eave fits its footprint on the slope.
  const dormer: Dormer = {
    id: 'd',
    at: { x: 3, z: 0.3 },
    width: 1.4,
    frontHeight: 0.3,
    style: 'gable',
    pitchDeg: 30,
    windowStyle: 'classic',
    panes: { across: 1, down: 1 },
    finish: DEFAULT_FINISH.wall(),
    roofFinish: DEFAULT_FINISH.slopes(false),
  }

  it('a gable with a dormer has its rafters split where the dormer stands, and none run through it', () => {
    const plain = houseWith('gable')
    const doc = houseWith('gable', { dormers: [dormer] })
    const footprints = dormerFootprints(doc.roofs.r)
    expect(footprints).toHaveLength(1)
    const beams = beamsOf(doc, doc.roofs.r)
    expect(beams.length).toBeGreaterThan(beamsOf(plain, plain.roofs.r).length - 4)
    // Along every beam, twenty samples: none lies inside the dormer's footprint.
    for (const beam of beams) {
      for (let i = 0; i <= 20; i++) {
        const t = i / 20
        const p = { x: beam.a.x + (beam.b.x - beam.a.x) * t, z: beam.a.z + (beam.b.z - beam.a.z) * t }
        expect(deepInside(p, footprints[0])).toBe(false)
      }
    }
    // And the footprint did take something: some beams are gone or shortened.
    expect(beams.length).not.toBe(21)
  })

  it('a dormer that is not there leaves the rafters whole', () => {
    const doc = houseWith('gable', { dormers: [] })
    expect(beamsOf(doc, doc.roofs.r)).toHaveLength(21)
  })
})