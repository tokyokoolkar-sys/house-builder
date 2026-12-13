// R3 corners, review fixes: the parapet edge makes the slab's own decision at each sharp corner (so it and the free-edge
// railings never stand outside the slab), the overhang stays clear of the walls' corner whatever the overhang, only
// convex corners are covered, and only the walls holding the two edges count.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { parapetEdge, parapetEdgeIn } from '../../core/parapets'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { freeEdgeRailings } from '../railings/railingPlace'
import { wallPrisms } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { edgeSupports, flatCornerWalls } from './edgeSupports'
import { offsetOutline } from './outline'
import { reachFromOutline } from './roofGeometry'
import { flatRoofOutline } from './surface'

const pts = (...xz: [number, number][]): Vec2[] => xz.map(([x, z]) => ({ x, z }))
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z
const unit = (a: Vec2): Vec2 => {
  const length = Math.hypot(a.x, a.z)
  return { x: a.x / length, z: a.z / length }
}
const porch = Object.values(referenceHouses().cottage.roofs).find((r) => r.style === 'flat')!
const finish = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }

/** Walls round the outline (edge i one wall, thickness[i], centred) and a flat roof on the same nodes, proud 0. */
function walledRoof(nodes: Vec2[], thickness: number | number[], overhang: number | number[]): { doc: HouseDoc; roof: RoofShape } {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    const t = typeof thickness === 'number' ? thickness : thickness[i]
    doc.walls[`w${i}`] = { id: `w${i}`, levelId, a, b, bulge: 0, thickness: t, finish } as unknown as Wall
  })
  const overhangs = typeof overhang === 'number' ? nodes.map(() => overhang) : overhang
  const roof: RoofShape = { ...porch, id: 'flat', levelId, nodes, bulges: nodes.map(() => 0), overhangs, dormers: undefined }
  doc.roofs = { flat: roof }
  return { doc, roof }
}

/** A wedge with its sharp corner, node 0, at the origin, opening to +x; clockwise with `clockwise`. */
const wedge = (degrees: number, clockwise = false, long = 4): Vec2[] => {
  const half = (degrees * Math.PI) / 360
  const [a, b] = pts([long * Math.cos(half), long * Math.sin(half)], [long * Math.cos(half), -long * Math.sin(half)])
  return clockwise ? [{ x: 0, z: 0 }, b, a] : [{ x: 0, z: 0 }, a, b]
}

function bisector(nodes: readonly Vec2[], k: number): Vec2 {
  const p = nodes[k]
  const before = unit(sub(nodes[(k + nodes.length - 1) % nodes.length], p))
  const after = unit(sub(nodes[(k + 1) % nodes.length], p))
  return unit({ x: -(before.x + after.x), z: -(before.z + after.z) })
}

/** Every corner of the wall pieces drawn near the node, as the walls draw them. */
function wallCornerPoints(doc: HouseDoc, node: Vec2, only?: readonly string[]): Vec2[] {
  const walls = Object.values(doc.walls)
  const joins = wallJoins(walls)
  return walls
    .filter((w) => !only || only.includes(w.id))
    .filter((w) => Math.hypot(w.a.x - node.x, w.a.z - node.z) < 1e-6 || Math.hypot(w.b.x - node.x, w.b.z - node.z) < 1e-6)
    .flatMap((w) => wallPrisms(w, [], 3, joins.get(w.id)!).flatMap((prism) => prism.corners))
    .filter((p) => Math.hypot(p.x - node.x, p.z - node.z) <= 2.5 * Math.max(...walls.map((w) => w.thickness ?? 0.15)) + 1e-9)
    .map(({ x, z }) => ({ x, z }))
}

const distanceToRing = (p: Vec2, ring: readonly Vec2[]) =>
  Math.min(
    ...ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]
      const ab = sub(b, a)
      const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)))
      return Math.hypot(p.x - a.x - ab.x * t, p.z - a.z - ab.z * t)
    }),
  )
const covered = (p: Vec2, ring: readonly Vec2[]) => pointInPolygon(p, ring) || distanceToRing(p, ring) <= 1e-6
const tipAlong = (ring: readonly Vec2[], node: Vec2, direction: Vec2) => Math.max(...ring.map((p) => dot(sub(p, node), direction)))
/** main's slab: plain bevels */
const plainOutline = (doc: HouseDoc, roof: RoofShape) => {
  const supports = edgeSupports(doc, roof)
  return offsetOutline(roof.nodes, roof.bulges, roof.overhangs.map((overhang, i) => reachFromOutline(overhang, supports[i])))
}
const round = (n: number) => Math.round(n * 1000) / 1000

interface Case {
  name: string
  nodes: Vec2[]
  thickness: number | number[]
  overhang: number | number[]
}

const repros: Case[] = [
  { name: '50 degrees, overhang 0.5', nodes: wedge(50), thickness: 0.2, overhang: 0.5 },
  { name: '60 degrees clockwise, overhang 0.3', nodes: wedge(60, true), thickness: 0.2, overhang: 0.3 },
  { name: '70 degrees, walls 0.1/0.2/0.4', nodes: wedge(70), thickness: [0.1, 0.2, 0.4], overhang: 0.3 },
  { name: '30 degrees, overhang 0.05', nodes: wedge(30), thickness: 0.2, overhang: 0.05 },
  { name: '85 degrees, overhangs 0.5/0.3/0', nodes: wedge(85), thickness: 0.2, overhang: [0.5, 0.3, 0] },
]
const sweep: Case[] = []
for (let degrees = 10; degrees <= 85; degrees += 5) {
  for (let tenths = 0; tenths <= 15; tenths++) {
    const overhang = tenths / 10
    sweep.push({ name: `${degrees} degrees, overhang ${overhang}`, nodes: wedge(degrees), thickness: 0.2, overhang })
    sweep.push({ name: `${degrees} degrees clockwise, overhang ${overhang}`, nodes: wedge(degrees, true), thickness: 0.2, overhang })
    sweep.push({ name: `${degrees} degrees, walls 0.1/0.2/0.4, overhang ${overhang}`, nodes: wedge(degrees), thickness: [0.1, 0.2, 0.4], overhang })
  }
}

/** The points of `ring` off `slab` (by more than 1e-6). */
const off = (ring: readonly Vec2[], slab: readonly Vec2[]) => ring.filter((p) => !covered(p, slab))

describe('the parapet edge and the free-edge railings stand on the slab (R3 corners, review)', () => {
  const mainOutside: string[] = []
  const failures: string[] = []
  for (const c of [...repros, ...sweep]) {
    const { doc, roof } = walledRoof(c.nodes, c.thickness, c.overhang)
    // Where main's parapet edge already stood off main's slab, it is left as it was.
    if (off(parapetEdge(roof), plainOutline(doc, roof)).length) {
      mainOutside.push(c.name)
      continue
    }
    const slab = flatRoofOutline(doc, roof)
    const edge = off(parapetEdgeIn(doc, roof), slab)
    let n = 0
    const rails = off(freeEdgeRailings(doc, { kind: 'roof', id: 'flat' }, () => `r${n++}`).flatMap((r) => r.nodes), slab)
    if (edge.length || rails.length) {
      const worst = Math.max(...[...edge, ...rails].map((p) => distanceToRing(p, slab)))
      failures.push(`${c.name}: ${edge.length} edge, ${rails.length} railing points off, by ${round(worst)}`)
    }
  }
  it('every parapet-edge point and every railing node lies on or inside the slab outline', () => {
    expect(failures).toEqual([])
  })
  it("main's own outside cases are only the known one", () => {
    // 60 degrees at 1.3: main's miter (slab) and bevel (parapet) fall either side of the 2·d limit.
    expect(mainOutside).toEqual(['85 degrees, overhangs 0.5/0.3/0', '60 degrees, overhang 1.3', '60 degrees clockwise, overhang 1.3'])
  })
  for (const [degrees, overhang] of [[30, 0.05], [30, 1.4], [50, 0.5], [70, 0.3]]) {
    it(`${degrees} degrees, overhang ${overhang}: the parapet's tip is the slab's cut moved in by the parapet's inset, not a bevel of its own`, () => {
      // The parapet's edges sit 0.1 (half the wall) inside the slab's; they cross overhang / sin(half the corner) out.
      const { doc, roof } = walledRoof(wedge(degrees), 0.2, overhang)
      const b = bisector(roof.nodes, 0)
      const slabTip = tipAlong(flatRoofOutline(doc, roof), roof.nodes[0], b)
      const crossing = overhang / Math.sin((degrees * Math.PI) / 360)
      expect(tipAlong(parapetEdgeIn(doc, roof), roof.nodes[0], b)).toBeCloseTo(Math.min(crossing, slabTip - 0.1), 9)
    })
  }
})

describe("the overhang stays clear of the walls' corner (R3 corners, review)", () => {
  for (const degrees of [30, 50]) {
    it(`${degrees} degrees: the tip never falls back as the overhang grows, and clears the walls by the overhang`, () => {
      const tips: number[] = []
      for (let k = 0; k <= 40; k++) {
        const overhang = k * 0.05
        const { doc, roof } = walledRoof(wedge(degrees), 0.2, overhang)
        const b = bisector(roof.nodes, 0)
        const tip = tipAlong(flatRoofOutline(doc, roof), roof.nodes[0], b)
        const wallTip = tipAlong(wallCornerPoints(doc, roof.nodes[0]), roof.nodes[0], b)
        expect(tip - wallTip, `overhang ${overhang}`).toBeGreaterThanOrEqual(overhang - 1e-9)
        tips.push(tip)
      }
      const drops = tips.flatMap((tip, k) => (k > 0 && tip < tips[k - 1] - 1e-9 ? [`${round((k - 1) * 0.05)} -> ${round(k * 0.05)}: ${round(tips[k - 1])} -> ${round(tip)}`] : []))
      expect(drops).toEqual([])
    })
  }
})

describe('only convex corners, only the walls holding the two edges (R3 corners, review)', () => {
  it('a reflex corner, the point of a V-notch, gets no cover', () => {
    const { doc, roof } = walledRoof(pts([0, 0], [2, 0], [3, 3], [4, 0], [6, 0], [6, 4], [0, 4]), 0.2, 0.3)
    expect(flatCornerWalls(doc, roof)).toBeUndefined()
  })
  it('a garden wall leaving the tip outward does not enter the cover', () => {
    const { doc, roof } = walledRoof(wedge(30), 0.2, 0.3)
    doc.walls.garden = { ...doc.walls.w0, id: 'garden', a: { x: 0, z: 0 }, b: { x: -3, z: 0 } }
    // Every point of the cover lies in the band of one of the two edges' walls (w0 along edge 0, w2 along edge 2).
    const inBand = (p: Vec2, wall: Wall) => {
      const along = unit(sub(wall.b, wall.a))
      const q = sub(p, wall.a)
      return Math.abs(q.x * along.z - q.z * along.x) <= 0.1 + 1e-9
    }
    const cover = flatCornerWalls(doc, roof)?.[0] ?? []
    expect(cover.length).toBeGreaterThan(0)
    expect(cover.filter((p) => !inBand(p, doc.walls.w0) && !inBand(p, doc.walls.w2))).toEqual([])
    // The garden wall's own end (0.4 out along the bisector, -x) is not covered: the tip reaches no further than
    // the two walls' mitre alone would take it (0.386 + 0.3).
    const alone = walledRoof(wedge(30), 0.2, 0.3)
    const b = bisector(roof.nodes, 0)
    expect(tipAlong(flatRoofOutline(doc, roof), roof.nodes[0], b)).toBeLessThanOrEqual(tipAlong(flatRoofOutline(alone.doc, alone.roof), roof.nodes[0], b) + 1e-9)
  })
})
