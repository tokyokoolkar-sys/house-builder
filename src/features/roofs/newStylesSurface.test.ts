// The new styles' surface (roofSurfaceAt) is the mesh as drawn, top and underside, with odd overhangs and outlines.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { hasLevelAbove, levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { edgeSupports } from './edgeSupports'
import { drawnStyle, roofGeometry } from './roofGeometry'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roofOf = (nodes: Vec2[], patch: Partial<RoofShape>): RoofShape => ({
  id: 'r1', levelId: 'ground', nodes, bulges: nodes.map(() => 0), style: 'flat', pitchDeg: 35, pitchDegB: 35,
  ridgeAlongFirstEdge: true, overhangs: nodes.map(() => 0.3), baseOffset: 0, slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' }, ends: { kind: 'plaster', color: 'chalk' }, ...patch,
})
let seed = 99
const rnd = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647)

function compare(doc: HouseDoc, roof: RoofShape, n = 400) {
  const g = roofGeometry(roof, levelTop(doc, roof.levelId), hasLevelAbove(doc, roof.levelId), edgeSupports(doc, roof))
  const pos = g.getAttribute('position').array as ArrayLike<number>
  let nan = 0
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) nan++
  const mesh = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }))
  const ray = new Raycaster()
  const xs = roof.nodes.map((p) => p.x), zs = roof.nodes.map((p) => p.z)
  const bad: string[] = []
  let worstTop = 0, worstUnder = 0, inside = 0
  for (let i = 0; i < n; i++) {
    const p = at(Math.min(...xs) - 1.5 + (Math.max(...xs) - Math.min(...xs) + 3) * rnd(), Math.min(...zs) - 1.5 + (Math.max(...zs) - Math.min(...zs) + 3) * rnd())
    ray.set(new Vector3(p.x, 80, p.z), new Vector3(0, -1, 0))
    const hs = ray.intersectObject(mesh, false).map((h) => h.point.y)
    const s = roofSurfaceAt(doc, roof, p)
    if (!s) { if (hs.length) bad.push(`null at ${p.x.toFixed(2)},${p.z.toFixed(2)} but mesh ${hs.map((h) => h.toFixed(3))}`); continue }
    inside++
    if (hs.length < 2) { bad.push(`surface at ${p.x.toFixed(2)},${p.z.toFixed(2)} but mesh hits ${hs.length}`); continue }
    worstTop = Math.max(worstTop, Math.abs(hs[0] - s.top))
    const du = Math.abs(hs[hs.length - 1] - s.under)
    if (du > 0.001) bad.push(`under ${s.under.toFixed(3)} vs mesh ${hs[hs.length - 1].toFixed(3)} at ${p.x.toFixed(2)},${p.z.toFixed(2)}`)
    worstUnder = Math.max(worstUnder, du)
  }
  return { nan, inside, worstTop, worstUnder, bad: bad.slice(0, 4), badCount: bad.length }
}

const rect = [at(0, 0), at(5, 0), at(5, 3), at(0, 3)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]
describe('the surface of the new styles matches the mesh', () => {
  const cases: [string, RoofShape, boolean][] = []
  for (const h of [0, 1, 2, 3]) cases.push([`shed hi${h}`, roofOf(rect, { style: 'shed', highEdge: h, overhangs: [0.1, 0.9, 0, 0.5], baseOffset: 0.25, pitchDeg: 20 }), false])
  cases.push(['butterfly unequal', roofOf(rect, { style: 'butterfly', pitchDeg: 10, pitchDegB: 30, overhangs: [0.7, 0, 0.2, 1.1], baseOffset: -0.2 }), false])
  cases.push(['butterfly ridge2', roofOf(rect, { style: 'butterfly', ridgeAlongFirstEdge: false, pitchDeg: 25, pitchDegB: 15, overhangs: [0, 0.4, 0.9, 0.1] }), true])
  cases.push(['hip L odd', roofOf(L, { style: 'hip', overhangs: [0.1, 0.8, 0, 0.5, 0.3, 1.0], baseOffset: 0.3, pitchDeg: 40 }), true])
  cases.push(['hip rect zero', roofOf(rect, { style: 'hip', overhangs: [0, 0, 0, 0] }), false])
  cases.push(['hip spike', roofOf([at(0, 0), at(6, 0), at(6, 4), at(3.5, 4), at(3, 5), at(2.5, 4), at(0, 4)], { style: 'hip' }), false])
  cases.push(['hip needle', roofOf([at(0, 0), at(6, 0), at(6, 4), at(3.01, 4), at(3, 9), at(2.99, 4), at(0, 4)], { style: 'hip' }), false])
  cases.push(['hip nearCollinear', roofOf([at(0, 0), at(5, 0.0001), at(10, 0), at(10, 3), at(0, 3)], { style: 'hip' }), false])
  it.each(cases)('%s', (_, roof, upper) => {
    const doc = emptyDoc()
    if (upper) { doc.levels.push({ id: 'up', height: 2.7 }); roof.levelId = 'up' }
    expect(drawnStyle(roof)).toBe(roof.style)
    const r = compare(doc, roof)
    expect(r.nan).toBe(0)
    expect(r.badCount).toBe(0)
    expect(r.worstTop).toBeLessThan(0.001)
  })
})
