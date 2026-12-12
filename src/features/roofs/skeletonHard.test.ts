// The straight skeleton on hard outlines (SPEC v15 rule 15): it gives sound faces (simple, monotone along their edge,
// tiling the outline with no step) or none, and never hangs.
import { describe, expect, it } from 'vitest'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { inwardDistance, straightSkeleton, type SkeletonFace } from './skeleton'

const at = (x: number, z: number): Vec2 => ({ x, z })
const ring = (...pts: [number, number][]) => pts.map(([x, z]) => at(x, z))
let seed = 12345
const rnd = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647)

function segDist(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b.x - a.x, dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t))
}
const onSeg = (p: Vec2, a: Vec2, b: Vec2, tol: number) => segDist(p, a, b) < tol

/** null when sound, else the reason. */
function problem(poly: Vec2[], faces: SkeletonFace[]): string | null {
  const n = poly.length
  const xs = poly.map((p) => p.x), zs = poly.map((p) => p.z)
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
  const tol = 1e-6 * size
  if (faces.length !== n) return `faces ${faces.length} != ${n}`
  for (const f of faces) {
    if (!isSimplePolygon(f.polygon)) return `face ${f.edge} not simple`
    for (const p of f.polygon) if (inwardDistance(poly, f.edge, p) < -tol) return `face ${f.edge} below eave`
  }
  for (const f of faces) {
    const a = poly[f.edge], b = poly[(f.edge + 1) % n]
    const L = Math.hypot(b.x - a.x, b.z - a.z), d = { x: (b.x - a.x) / L, z: (b.z - a.z) / L }
    const ss = f.polygon.map((p) => (p.x - a.x) * d.x + (p.z - a.z) * d.z)
    const lo = Math.min(...ss), hi = Math.max(...ss)
    for (let k = 1; k < 40; k++) {
      const s0 = lo + ((hi - lo) * (k + 0.37)) / 40
      let c = 0
      f.polygon.forEach((_, i) => { const u = ss[i], v = ss[(i + 1) % ss.length]; if ((u - s0) * (v - s0) < 0) c++ })
      if (c > 2) return `face ${f.edge} not monotone (${c} crossings)`
    }
  }
  const total = faces.reduce((s, f) => s + Math.abs(signedArea(f.polygon)), 0)
  if (Math.abs(total - Math.abs(signedArea(poly))) > 1e-6 * Math.abs(signedArea(poly))) return `area ${total} vs ${signedArea(poly)}`
  // continuity including T-junctions
  for (const f of faces) for (const p of f.polygon) for (const g of faces) {
    if (g === f) continue
    if (!g.polygon.some((a, i) => onSeg(p, a, g.polygon[(i + 1) % g.polygon.length], tol))) continue
    const d = Math.abs(inwardDistance(poly, f.edge, p) - inwardDistance(poly, g.edge, p))
    if (d > 1e-5 * size) return `step ${d.toFixed(6)} between faces ${f.edge},${g.edge} at ${p.x.toFixed(4)},${p.z.toFixed(4)}`
  }
  // sampled tiling and height <= distance to boundary
  let inside = 0
  for (let i = 0; i < 1500; i++) {
    const p = at(Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * rnd(), Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * rnd())
    if (!pointInPolygon(p, poly)) continue
    inside++
    const hits = faces.filter((f) => pointInPolygon(p, f.polygon))
    if (hits.length !== 1) return `point ${p.x.toFixed(3)},${p.z.toFixed(3)} in ${hits.length} faces`
    const h = inwardDistance(poly, hits[0].edge, p)
    const bd = Math.min(...poly.map((a, k) => segDist(p, a, poly[(k + 1) % n])))
    if (h > bd + tol) return `height ${h} over boundary distance ${bd}`
    if (h < -tol) return `negative height`
  }
  return inside > 0 ? null : 'no sample fell inside'
}

function star(count: number, r0: number, r1: number): Vec2[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2
    const r = r0 + (r1 - r0) * rnd()
    return at(r * Math.cos(a), r * Math.sin(a))
  })
}
function comb(teeth: number, w = 1, h = 3): Vec2[] {
  const pts: [number, number][] = [[0, 0], [teeth * 2 * w - w, 0]]
  for (let t = teeth - 1; t >= 0; t--) {
    const x = t * 2 * w
    pts.push([x + w, h], [x, h])
    if (t > 0) pts.push([x, 1], [x - w, 1])
  }
  return ring(...pts)
}
function staircase(steps: number): Vec2[] {
  const pts: [number, number][] = [[0, 0], [steps, 0]]
  for (let s = steps; s > 0; s--) pts.push([s, steps - s + 1], [s - 1, steps - s + 1])
  return ring(...pts)
}
function spiral(turnsSegs: number): Vec2[] {
  const out: Vec2[] = [], inn: Vec2[] = []
  for (let i = 0; i <= turnsSegs; i++) {
    const a = i * 0.35, r = 2 + a * 0.6
    out.push(at((r + 0.8) * Math.cos(a), (r + 0.8) * Math.sin(a)))
    inn.push(at(r * Math.cos(a), r * Math.sin(a)))
  }
  return [...out, ...inn.reverse()]
}
const regular = (k: number, r = 5) => Array.from({ length: k }, (_, i) => at(r * Math.cos((2 * Math.PI * i) / k), r * Math.sin((2 * Math.PI * i) / k)))

const CASES: [string, Vec2[]][] = []
for (const n of [8, 12, 20, 40, 60, 100]) for (let k = 0; k < 6; k++) CASES.push([`star${n}-${k}`, star(n, 1.5, 5)])
for (const t of [2, 3, 5, 8, 15]) CASES.push([`comb${t}`, comb(t)])
for (const s of [2, 3, 6, 12, 25]) CASES.push([`stairs${s}`, staircase(s)])
for (const s of [12, 30, 50]) CASES.push([`spiral${s}`, spiral(s)])
for (const k of [40, 48, 64, 97]) CASES.push([`regular${k}`, regular(k)])
for (const k of [40, 64]) CASES.push([`perturbed${k}`, regular(k).map((p) => at(p.x + (rnd() - 0.5) * 0.05, p.z + (rnd() - 0.5) * 0.05))])
CASES.push(['rectCollinear', ring([0, 0], [2, 0], [4, 0], [4, 1.5], [4, 3], [1, 3], [0, 3])])
CASES.push(['rectCollinearMany', ring([0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1])])
CASES.push(['LCollinear', ring([0, 0], [3, 0], [6, 0], [6, 2], [4, 2], [2, 2], [2, 4], [2, 6], [0, 6], [0, 3])])
CASES.push(['shortChamfer', ring([0, 0], [4, 0], [4, 3 - 1e-4], [4 - 1e-4, 3], [0, 3])])
CASES.push(['shortChamfer1mm', ring([0, 0], [4, 0], [4, 2.999], [3.999, 3], [0, 3])])
CASES.push(['shortEdgeL', ring([0, 0], [6, 0], [6, 2], [2.001, 2], [2, 2.001], [2, 6], [0, 6])])
CASES.push(['needleNotch', ring([0, 0], [6, 0], [6, 4], [3.01, 4], [3, 0.5], [2.99, 4], [0, 4])])
CASES.push(['needleSpikeOut', ring([0, 0], [6, 0], [6, 4], [3.01, 4], [3, 9], [2.99, 4], [0, 4])])
CASES.push(['nearCollinearReflex', ring([0, 0], [5, 0], [10, -0.001], [10, 3], [0, 3])])
CASES.push(['nearCollinearReflex2', ring([0, 0], [5, 0.0001], [10, 0], [10, 3], [0, 3])])
CASES.push(['equalUs', ring([0, 0], [6, 0], [6, 4], [4, 4], [4, 2], [2, 2], [2, 4], [0, 4])])
CASES.push(['squareNotchCentre', ring([0, 0], [4, 0], [4, 4], [2.5, 4], [2, 2], [1.5, 4], [0, 4])])
CASES.push(['vertexEvent', ring([0, 0], [4, 0], [4, 4], [2, 2], [0, 4])]) // reflex hits apex region
CASES.push(['arrow', ring([0, 0], [2, 1], [4, 0], [2, 4])])
CASES.push(['bigCoords', ring([1000, 1000], [1006, 1000], [1006, 1002], [1002, 1002], [1002, 1006], [1000, 1006])])
CASES.push(['hugeScale', ring([0, 0], [6000, 0], [6000, 2000], [2000, 2000], [2000, 6000], [0, 6000])])
CASES.push(['tinyScale', ring([0, 0], [0.006, 0], [0.006, 0.002], [0.002, 0.002], [0.002, 0.006], [0, 0.006])])

describe('the straight skeleton on hard outlines', () => {
  it('never returns wrong faces, never hangs', () => {
    const wrong: string[] = []
    const nulls: string[] = []
    const slow: string[] = []
    for (const [name, poly] of CASES) {
      for (const [tag, p] of [['ccw', poly], ['cw', [...poly].reverse()]] as const) {
        expect(isSimplePolygon(p as Vec2[])).toBe(true)
        const t0 = performance.now()
        const faces = straightSkeleton(p as Vec2[])
        const ms = performance.now() - t0
        if (ms > 200) slow.push(`${name}/${tag} ${ms.toFixed(0)}ms n=${p.length}`)
        if (!faces) { nulls.push(`${name}/${tag} (${ms.toFixed(1)}ms)`); continue }
        const why = problem(p as Vec2[], faces)
        if (why) wrong.push(`${name}/${tag}: ${why}`)
      }
    }
    expect(wrong).toEqual([])
    expect(slow).toEqual([])
    // Only outlines too close to degenerate to roof are refused, and never a plain one.
    expect(nulls.filter((name) => !/needle|nearCollinear|shortChamfer|shortEdge|tiny/.test(name))).toEqual([])
  }, 300000)

  it('duplicates are refused', () => {
    expect(straightSkeleton(ring([0, 0], [4, 0], [4, 3], [4, 3], [0, 3]))).toBeNull()
    expect(straightSkeleton(ring([0, 0], [4, 0], [4, 3], [0, 3], [0, 0]))).toBeNull()
  })
})

describe('near-degenerate outlines', () => {
  it.each([
    ['a needle spike out', ring([0, 0], [6, 0], [6, 4], [3.01, 4], [3, 9], [2.99, 4], [0, 4])],
    ['a corner nearly in line, bent in', ring([0, 0], [5, 0.0001], [10, 0], [10, 3], [0, 3])],
  ])('give simple faces with no repeated corner, or none: %s', (_, poly) => {
    for (const p of [poly, [...poly].reverse()]) {
      const faces = straightSkeleton(p)
      if (!faces) continue
      expect(problem(p, faces)).toBeNull()
      for (const face of faces) face.polygon.forEach((q, i) => expect(Math.hypot(q.x - face.polygon[(i + 1) % face.polygon.length].x, q.z - face.polygon[(i + 1) % face.polygon.length].z)).toBeGreaterThan(1e-7))
    }
  })
})
