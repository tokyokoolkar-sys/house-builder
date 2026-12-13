// R3 corners: a flat roof's sharp corner covers the walls' mitre. Where both edges at a flat roof's corner stand on walls,
// the corner is not bevelled short of the walls' joined corner: its tip reaches the walls' tip plus the smaller overhang.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { parapetsOf, roofTopOnLevel } from '../../core/parapets'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { railingOf } from '../railings/railingPlace'
import { heightAt, walkWorld } from '../../scene/walk/walker'
import { wallPrisms } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { edgeSupports } from './edgeSupports'
import { offsetOutline } from './outline'
import { flatCornersOf, flatSupportsOf } from './roofEdges'
import { reachFromOutline, roofGeometry } from './roofGeometry'
import { flatRoofOutline, roofSurfaceAt } from './surface'

const pts = (...xz: [number, number][]): Vec2[] => xz.map(([x, z]) => ({ x, z }))
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z
const unit = (a: Vec2): Vec2 => {
  const length = Math.hypot(a.x, a.z)
  return { x: a.x / length, z: a.z / length }
}

const porch = Object.values(referenceHouses().cottage.roofs).find((r) => r.style === 'flat')!

/** Walls round the outline (edge i one wall, `thickness[i]` thick, centred) and a flat roof on the same nodes. */
function walledRoof(nodes: Vec2[], thickness: number | number[], overhang = 0.3, walled = nodes.map(() => true)): { doc: HouseDoc; roof: RoofShape } {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  nodes.forEach((a, i) => {
    if (!walled[i]) return
    const b = nodes[(i + 1) % nodes.length]
    const t = typeof thickness === 'number' ? thickness : thickness[i]
    doc.walls[`w${i}`] = { id: `w${i}`, levelId, a, b, bulge: 0, thickness: t, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } } as Wall
  })
  const roof: RoofShape = { ...porch, id: 'flat', levelId, nodes, bulges: nodes.map(() => 0), overhangs: nodes.map(() => overhang), dormers: undefined }
  doc.roofs = { flat: roof }
  return { doc, roof }
}

/** The outward bisector at node k of the outline (a convex corner). */
function bisector(nodes: readonly Vec2[], k: number): Vec2 {
  const p = nodes[k]
  const before = unit(sub(nodes[(k + nodes.length - 1) % nodes.length], p))
  const after = unit(sub(nodes[(k + 1) % nodes.length], p))
  return unit({ x: -(before.x + after.x), z: -(before.z + after.z) })
}

/** Every corner of the wall pieces drawn near the node (within 2.5 wall thicknesses), as the walls draw them. */
function wallCornerPoints(doc: HouseDoc, node: Vec2): Vec2[] {
  const walls = Object.values(doc.walls)
  const joins = wallJoins(walls)
  return walls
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

/** The furthest the ring reaches from `node` along `direction`. */
const tipAlong = (ring: readonly Vec2[], node: Vec2, direction: Vec2) => Math.max(...ring.map((p) => dot(sub(p, node), direction)))

/** The outline as it was before R3: each edge pushed out by its overhang from its support, plain bevels. */
const plainOutline = (doc: HouseDoc, roof: RoofShape) => {
  const supports = edgeSupports(doc, roof)
  return offsetOutline(roof.nodes, roof.bulges, roof.overhangs.map((overhang, i) => reachFromOutline(overhang, supports[i])))
}

const wedge = (degrees: number, long = 5): Vec2[] => {
  const turn = (degrees * Math.PI) / 180
  return pts([0, 0], [long, 0], [long * Math.cos(turn), long * Math.sin(turn)])
}

interface SharpCase {
  name: string
  nodes: Vec2[]
  thickness: number | number[]
  /** the sharp corner's node */
  k: number
}

const sharp: SharpCase[] = [
  { name: 'walls (0,0)-(4,0)-(0,4), at (4,0)', nodes: pts([0, 0], [4, 0], [0, 4]), thickness: 0.15, k: 1 },
  { name: 'triangle (0,0)-(6,0)-(0,1.5), at (6,0)', nodes: pts([0, 0], [6, 0], [0, 1.5]), thickness: 0.15, k: 1 },
  { name: 'a 30 degree wedge on 0.30 walls', nodes: wedge(30), thickness: 0.3, k: 0 },
  { name: 'an uneven corner: 0.30 and 0.15 walls at (6,0)', nodes: pts([0, 0], [6, 0], [0, 1.5]), thickness: [0.3, 0.15, 0.15], k: 1 },
]

describe("a flat roof's sharp walled corner covers the walls' mitre (R3 corners)", () => {
  for (const { name, nodes, thickness, k } of sharp) {
    it(`${name}: every wall point is under the roof, and the tip clears the wall's by the overhang`, () => {
      const { doc, roof } = walledRoof(nodes, thickness)
      const outline = flatRoofOutline(doc, roof)
      const walls = wallCornerPoints(doc, nodes[k])
      expect(walls.length).toBeGreaterThan(0)
      const outside = walls.filter((p) => !covered(p, outline))
      expect(outside).toEqual([])
      const b = bisector(nodes, k)
      const wallTip = tipAlong(walls, nodes[k], b)
      expect(tipAlong(outline, nodes[k], b)).toBeGreaterThanOrEqual(wallTip + 0.3 - 1e-9)
    })
  }

  it('reaches the measured repros: (4,0) roof past the wall by the overhang, not 0.167 short', () => {
    const { doc, roof } = walledRoof(pts([0, 0], [4, 0], [0, 4]), 0.15, 0)
    const b = bisector(roof.nodes, 1)
    const wallTip = tipAlong(wallCornerPoints(doc, roof.nodes[1]), roof.nodes[1], b)
    // The diagnosis measured the wall's tip at 0.195 and the roof's at 0.028 (overhang 0): -0.167.
    expect(wallTip).toBeCloseTo(0.196, 3)
    expect(tipAlong(flatRoofOutline(doc, roof), roof.nodes[1], b)).toBeCloseTo(wallTip, 9)
  })
})

describe('corners the rule leaves alone are as they were (R3 corners)', () => {
  const cases: [string, ReturnType<typeof walledRoof>][] = [
    ['a 90 degree walled corner', walledRoof(pts([0, 0], [4, 0], [4, 3], [0, 3]), 0.3)],
    ['a 60 degree walled corner', walledRoof(pts([0, 0], [4, 0], [2, 2 * Math.sqrt(3)]), 0.15)],
    // (R3 review: 'a 50 degree walled corner whose bevel already covers the wall', overhang 1, left here: its bevel
    // covers the wall but not by the overhang, so it is cut now; sharpCornersReview.test.ts sweeps it.)
    // The 30 degree corner is node 0, between edges 2 and 0: edge 0 has no wall.
    ['a sharp corner with one edge unwalled', walledRoof(wedge(30), 0.3, 0.3, [false, true, true])],
    ['no walls at all', walledRoof(wedge(30), 0.3, 0.3, [false, false, false])],
  ]
  for (const [name, { doc, roof }] of cases) {
    it(name, () => {
      expect(flatRoofOutline(doc, roof)).toEqual(plainOutline(doc, roof))
    })
  }
})

describe('the mesh, the surface, the parapets and the walker agree on the new corner (R3 corners)', () => {
  const { doc, roof } = walledRoof(pts([0, 0], [6, 0], [0, 1.5]), 0.15)
  const node = roof.nodes[1]
  const b = bisector(roof.nodes, 1)
  const tip = tipAlong(wallCornerPoints(doc, node), node, b) + 0.3
  const inside = { x: node.x + b.x * (tip - 0.005), z: node.z + b.z * (tip - 0.005) }
  const outside = { x: node.x + b.x * (tip + 0.005), z: node.z + b.z * (tip + 0.005) }
  const top = roofSurfaceAt(doc, roof, { x: 1, z: 0.5 })!.top

  it('the mesh reaches the tip', () => {
    const geometry = roofGeometry(roof, undefined, false, flatSupportsOf(doc, roof), undefined, [], undefined, flatCornersOf(doc, roof))
    const position = geometry.getAttribute('position')
    const ring: Vec2[] = []
    for (let i = 0; i < position.count; i++) ring.push({ x: position.getX(i), z: position.getZ(i) })
    expect(tipAlong(ring, node, b)).toBeCloseTo(tip, 5)
  })

  it('the surface', () => {
    expect(roofSurfaceAt(doc, roof, inside)).not.toBeNull()
    expect(roofSurfaceAt(doc, roof, outside)).toBeNull()
  })

  it('the parapets', () => {
    // R3 review: the parapet's edge is cut where the slab is, moved in by as much as its edges sit inside the slab's
    // (half the 0.15 wall), so the points either side of the parapet's tip, not the slab's.
    const edgeTip = tip - 0.075
    const inside = { x: node.x + b.x * (edgeTip - 0.005), z: node.z + b.z * (edgeTip - 0.005) }
    const outside = { x: node.x + b.x * (edgeTip + 0.005), z: node.z + b.z * (edgeTip + 0.005) }
    const base = roofTopOnLevel(doc, roof)
    const on = (p: Vec2) => {
      const d = { ...doc, railings: { r: railingOf('r', roof.levelId, [{ x: 1, z: 0.5 }, p], 'solid', base) } }
      return parapetsOf(d, roof)
    }
    expect(on(inside)).toEqual(['r'])
    expect(on(outside)).toEqual([])
  })

  it('the walker', () => {
    const world = walkWorld(doc)
    expect(heightAt(world, inside.x, inside.z, top + 1)).toBeCloseTo(top, 6)
    expect(heightAt(world, outside.x, outside.z, top + 1)).toBeLessThan(top - 0.01)
  })
})
