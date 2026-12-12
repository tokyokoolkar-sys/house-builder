// A hip's neighbouring faces meet with no step, over the eaves too, whatever the overhangs (SPEC v15 rule 15).
import { describe, expect, it } from 'vitest'
import type { RoofShape, Vec2 } from '../../core/types'
import { faceTop, type SlopeFace } from './pitched'
import { pitchedPiecesOf } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const hip = (nodes: Vec2[], overhangs: number[]): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'hip',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs,
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
})

function segmentGap(p: Vec2, a: Vec2, b: Vec2): number {
  const d = { x: b.x - a.x, z: b.z - a.z }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / (d.x * d.x + d.z * d.z)))
  return Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t)
}
const onOutline = (p: Vec2, face: SlopeFace) =>
  face.polygon.some((a, i) => segmentGap(p, a, face.polygon[(i + 1) % face.polygon.length]) < 1e-6)

/** The worst step between two faces at any corner of one that lies on the other's outline; and how many were checked. */
function worstStep(faces: readonly SlopeFace[]): { step: number; seen: number } {
  let step = 0
  let seen = 0
  for (const f of faces) {
    for (const g of faces) {
      if (f === g) continue
      for (const p of f.polygon) {
        if (!onOutline(p, g)) continue
        seen++
        step = Math.max(step, Math.abs(faceTop(f, p) - faceTop(g, p)))
      }
    }
  }
  return { step, seen }
}

const rect = [at(0, 0), at(5, 0), at(5, 3), at(0, 3)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]

describe('a hip roof’s seams', () => {
  it.each([
    ['a rectangle, overhangs 0.1 / 0.8', hip(rect, [0.1, 0.8, 0.1, 0.8])],
    ['a rectangle, every overhang different', hip(rect, [0, 0.4, 1.1, 0.25])],
    ['an L, odd overhangs (a reflex corner too)', hip(L, [0.1, 0.8, 0, 0.5, 0.3, 1.0])],
    ['a rectangle, equal overhangs', hip(rect, [0.3, 0.3, 0.3, 0.3])],
  ])('meet within 1 mm: %s', (_, roof) => {
    const pieces = pitchedPiecesOf(roof, 3)!
    const { step, seen } = worstStep(pieces.faces)
    expect(seen).toBeGreaterThan(roof.nodes.length * 2)
    expect(step).toBeLessThan(0.001)
  })

  it('leave the eave corner where the hip line from the wall corner meets the eaves', () => {
    // 5 × 3, overhangs 0.1 on the long sides and 0.8 on the short: the hip line from (5, 0) runs out at 45°, and
    // crosses the long side's eave (0.1 out, plus its reach) before the short one's.
    const pieces = pitchedPiecesOf(hip(rect, [0.1, 0.8, 0.1, 0.8]), 3)!
    const [south, east] = pieces.faces
    const seam = south.polygon.find((p) => east.polygon.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-9) && (p.x > 5 || p.z < 0))!
    expect(seam).toBeDefined()
    expect(seam.x - 5).toBeCloseTo(-seam.z, 9)
  })
})
