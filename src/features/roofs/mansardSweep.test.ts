// A mansard never throws, whatever its pitches and break (v17 fix pass 2): the break split is plain arithmetic, and a
// dormer on it fits or not without a boolean clipper.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import polygonClipping from 'polygon-clipping'
import { emptyDoc } from '../../core/doc'
import type { RoofShape, Vec2 } from '../../core/types'
import { fitDormer, newDormer } from './dormerEdit'
import { dormerFootprints, fittedDormers } from './dormers'
import { pitchedPiecesOf, roofCutPieces, roofGeometry } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const outlines: [string, Vec2[]][] = [
  ['10 × 7', [at(0, 0), at(10, 0), at(10, 7), at(0, 7)]],
  ['8 × 6', [at(0, 0), at(8, 0), at(8, 6), at(0, 6)]],
  ['the L at -5, -3', [at(-5, -3), at(3, -3), at(3, 0), at(0, 0), at(0, 4), at(-5, 4)]],
  ['the L at 0, 0', [at(0, 0), at(8, 0), at(8, 4), at(4, 4), at(4, 8), at(0, 8)]],
]
const mansard = (nodes: Vec2[], pitchDeg: number, pitchDegUpper: number, breakHeight: number): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'mansard',
  pitchDeg,
  pitchDegB: pitchDeg,
  pitchDegUpper,
  breakHeight,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.1),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
})
/** Every pitch 15..75, upper pitch and break of the browser sweep: 61 × 5 × 4 = 1220. */
const sweep = (nodes: Vec2[]): RoofShape[] => {
  const roofs: RoofShape[] = []
  for (let pitch = 15; pitch <= 75; pitch++) for (const upper of [15, 20, 30, 45, 60]) for (const b of [0.5, 1, 1.8, 3]) roofs.push(mansard(nodes, pitch, upper, b))
  return roofs
}
const finite = (values: ArrayLike<number>) => Array.prototype.every.call(values, (v: number) => Number.isFinite(v))

describe('a mansard over every pitch, upper pitch and break (v17 fix pass 2)', () => {
  // A guard that caught a throw says so on the console: none may have had to.
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => void (warn = vi.spyOn(console, 'warn').mockImplementation(() => {})))
  afterEach(() => {
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it.each(outlines)('%s: its pieces and geometry never throw, every vertex finite', (_, nodes) => {
    let throws = 0
    let bad = 0
    const roofs = sweep(nodes)
    expect(roofs).toHaveLength(1220)
    for (const roof of roofs) {
      try {
        const pieces = pitchedPiecesOf(roof, 2.7)!
        expect(pieces.faces.length).toBeGreaterThanOrEqual(nodes.length)
        if (!pieces.faces.every((face) => face.polygon.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z)) && Number.isFinite(face.h))) bad++
        const geometry = roofGeometry(roof, 2.7)
        if (!finite(geometry.getAttribute('position').array)) bad++
      } catch {
        throws++
      }
    }
    expect(throws).toBe(0)
    expect(bad).toBe(0)
  })

  it.each(outlines)('%s: with a dormer placed near an eave where it fits, never throws, every vertex finite', (_, nodes) => {
    let throws = 0
    let bad = 0
    let placed = 0
    const xs = nodes.map((p) => p.x)
    const zs = nodes.map((p) => p.z)
    // Near the first edge's middle (it runs along x at the lowest z on every outline here), just inside the wall.
    const spot = at((Math.min(...xs) + nodes[1].x) / 2, Math.min(...zs) + 0.2)
    for (const plain of sweep(nodes)) {
      try {
        const dormer = fitDormer(plain, newDormer(emptyDoc(), plain, spot, 'd'))
        if (!dormer) continue
        placed++
        const roof = { ...plain, dormers: [dormer] }
        expect(fittedDormers(roof)).toHaveLength(1)
        const holes = dormerFootprints(roof)
        const geometry = roofGeometry(roof, 2.7, false, undefined, undefined, holes)
        if (!finite(geometry.getAttribute('position').array)) bad++
        for (const { solid } of roofCutPieces(roof, geometry, 2.7, undefined, holes)) if (!finite(solid.getAttribute('position').array)) bad++
      } catch {
        throws++
      }
    }
    expect(throws).toBe(0)
    expect(bad).toBe(0)
    expect(placed).toBeGreaterThan(100)
  })
})

describe('when the clipper gives up on a dormer’s cut (v17 fix pass 2)', () => {
  it('draws the slope whole, says so once, and never throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const clip = vi.spyOn(polygonClipping, 'intersection').mockImplementation(() => {
      throw new Error('Unable to complete output ring')
    })
    try {
      const plain = { ...mansard(outlines[0][1], 70, 20, 1.8), style: 'hip' as const, pitchDeg: 45, pitchDegB: 45 }
      const dormer = fitDormer(plain, newDormer(emptyDoc(), plain, at(5, 0.8), 'd'))!
      expect(dormer).not.toBeNull()
      const roof = { ...plain, dormers: [dormer] }
      const holed = roofGeometry(roof, 2.7, false, undefined, undefined, dormerFootprints(roof))
      expect(holed.getAttribute('position').array).toEqual(roofGeometry(plain, 2.7).getAttribute('position').array)
      roofGeometry(roof, 2.7, false, undefined, undefined, dormerFootprints(roof))
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      clip.mockRestore()
      warn.mockRestore()
    }
  })
})
