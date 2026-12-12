// An "up to roof" wall's top is exactly the lowest roof underside over its line (SPEC v15 rule 17), however
// many roofs cover it and wherever their creases fall.
import { describe, expect, it } from 'vitest'
import { bottomOf, levelBase, wallTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { roofSurfaceAt } from '../roofs/surface'
import { at, docWith } from './testDocs'
import { pitchedRoofsOf, raisedTop, topLineAt } from './toRoof'

const roofOf = (id: string, nodes: Vec2[], patch: Partial<RoofShape>): RoofShape => ({
  id,
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'shed',
  pitchDeg: 25,
  pitchDegB: 25,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.3),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  ...patch,
})
const rect = (x0: number, z0: number, x1: number, z1: number) => [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]

/** The worst gap, over 400 samples along the wall, between its drawn top and max(own top, lowest underside). */
function worstGap(doc: HouseDoc, wall: Wall): number {
  const points = raisedTop(doc, wall)
  const own = wallTop(doc, wall) - bottomOf(wall)
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  const floor = levelBase(doc, wall.levelId) + bottomOf(wall)
  let worst = 0
  for (let i = 1; i < 400; i++) {
    const s = (length * i) / 400
    const p = { x: wall.a.x + ((wall.b.x - wall.a.x) * s) / length, z: wall.a.z + ((wall.b.z - wall.a.z) * s) / length }
    let under = Infinity
    for (const roof of pitchedRoofsOf(doc, wall)) {
      const surface = roofSurfaceAt(doc, roof, p)
      if (surface) under = Math.min(under, surface.under - floor)
    }
    const want = under === Infinity ? own : Math.max(own, under)
    const got = points ? topLineAt(points, s)(s) : own
    worst = Math.max(worst, Math.abs(got - want))
  }
  return worst
}

describe('an "up to roof" top follows the lowest underside exactly', () => {
  it('under two overlapping sheds sloping opposite ways, bending where their undersides cross', () => {
    const doc = docWith({ w: [0, 2, 6, 2] })
    doc.walls.w.toRoof = true
    doc.roofs.a = roofOf('a', rect(0, 0, 6, 4), { highEdge: 1 })
    doc.roofs.b = roofOf('b', rect(0, 0.5, 6, 3.5), { highEdge: 3 })
    expect(worstGap(doc, doc.walls.w)).toBeLessThan(1e-6)
    // The two undersides cross over the wall: the top peaks there and comes down both ways.
    const top = raisedTop(doc, doc.walls.w)!
    const peak = top.reduce((best, p) => (p.top > best.top ? p : best))
    expect(peak.s).toBeGreaterThan(0.5)
    expect(peak.s).toBeLessThan(5.5)
    expect(top[0].top).toBeLessThan(peak.top - 0.5)
    expect(top.at(-1)!.top).toBeLessThan(peak.top - 0.5)
  })

  it('across the valley and hip lines of an L-shaped hip, and half outside it', () => {
    const doc = docWith({ v: [1, -0.5, 1, 6.5], d: [0.2, 0.2, 5.8, 1.8], h: [0, 1, 9, 1], x: [3, 5, 3, 0] })
    for (const wall of Object.values(doc.walls)) wall.toRoof = true
    doc.roofs.r = roofOf('r', [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)], {
      style: 'hip',
      pitchDeg: 40,
      overhangs: [0.3, 0.6, 0.1, 0.2, 0.4, 0],
    })
    for (const wall of Object.values(doc.walls)) expect(worstGap(doc, wall)).toBeLessThan(1e-6)
  })

  it('on an upper level, standing on a base, under a butterfly', () => {
    const doc = docWith({ w: [0.5, 0, 0.5, 3], e: [0, 1.5, 5, 1.5] })
    doc.levels.push({ id: 'up', height: 2.7 })
    for (const wall of Object.values(doc.walls)) Object.assign(wall, { levelId: 'up', toRoof: true, base: 0.4 })
    doc.roofs.r = roofOf('r', rect(0, 0, 5, 3), { style: 'butterfly', levelId: 'up', pitchDeg: 15, pitchDegB: 30, baseOffset: 0.2 })
    for (const wall of Object.values(doc.walls)) expect(worstGap(doc, wall)).toBeLessThan(1e-6)
  })
})
