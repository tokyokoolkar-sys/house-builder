// v26 (roofs): an L-shaped hip's side arrows stand on the roof's surface, the inner corner's edges too (the r2p2
// report's "side arrow on an inner corner edge": it stood at 4.88 over a surface at 2.82).
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { sideArrow, wedgeArrow } from './arrows'
import { edgeSupports } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]

/** An L-shaped hip on walls round its outline: thickness unset (plain), 0.15, or none. */
function lHip(variant: 'unset' | 'set' | 'none'): { doc: HouseDoc; roof: RoofShape } {
  const doc = emptyDoc()
  if (variant !== 'none')
    L.forEach((a, i) => {
      const wall = { id: `w${i}`, levelId: 'ground', a, b: L[(i + 1) % L.length], bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } } as Wall
      if (variant === 'set') wall.thickness = 0.15
      doc.walls[wall.id] = wall
    })
  const roof: RoofShape = {
    id: 'r',
    levelId: 'ground',
    nodes: L,
    bulges: L.map(() => 0),
    style: 'hip',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: L.map(() => 0.3),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  doc.roofs.r = roof
  return { doc, roof }
}

describe("an L-shaped hip's arrows stand on its surface (v26)", () => {
  for (const variant of ['unset', 'set', 'none'] as const) {
    it(`walls ${variant}: every side arrow and wedge is at the surface's top under it`, () => {
      const { doc, roof } = lHip(variant)
      const base = levelTop(doc, roof.levelId) + roof.baseOffset
      const supports = edgeSupports(doc, roof)
      const faces = pitchedEdgeFaces(doc, roof)
      const arrows = roof.nodes.flatMap((_, i) => [sideArrow(roof, i, base, supports[i], faces), wedgeArrow(roof, i, base, supports[i], faces)])
      for (const arrow of arrows) {
        if (!arrow) continue
        // The tail is on the eave line, the surface's edge: read the surface a hair in from it, straight back in.
        const inside = at(arrow.at.x - arrow.direction.x * 1e-7, arrow.at.z - arrow.direction.z * 1e-7)
        const surface = roofSurfaceAt(doc, roof, inside)
        expect(surface, JSON.stringify(arrow.at)).not.toBeNull()
        expect(Math.abs(arrow.at.y - surface!.top), JSON.stringify(arrow.at)).toBeLessThan(1e-6)
      }
    })
  }
})
