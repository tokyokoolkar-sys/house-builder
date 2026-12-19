// v43 (SPEC v43 rules W1-W3): a floor's edge moves out whole to the face of a wall it runs along, and what joins it
// without a real corner moves out with it, so no step is left where a wall below stops or curves away.
import polygonClipping from 'polygon-clipping'
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { jogs } from '../../dev/fitSteps'
import { docWith, type Ends } from '../walls/testDocs'
import { drawnOutline } from './flush'
import { floorOutline } from './floorOutline'
import { grow } from './slab'

/** a wall's far face: the slab reaches it exactly (v43 J3; v42 stood it 2 mm past) */
const REACH = WALL_THICKNESS / 2
/** the sagitta of a quarter circle of radius 1 */
const QUARTER = 1 - Math.SQRT1_2

const P = (x: number, z: number): Vec2 => ({ x, z })

/** The ground's walls (curved ones given a bulge), and a first floor 'l1' over them. */
function below(walls: Record<string, Ends>, bulges: Record<string, number> = {}): HouseDoc {
  const doc = docWith(walls)
  for (const [id, bulge] of Object.entries(bulges)) doc.walls[id].bulge = bulge
  doc.levels.push({ id: 'l1', height: 3 })
  return doc
}

const floor = (nodes: Vec2[], bulges?: number[]): FloorShape => ({
  id: 'f',
  levelId: 'l1',
  nodes,
  ...(bulges ? { bulges } : {}),
  finish: { kind: 'oak', color: '#b98a5e' },
  height: 0,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

function bounds(outline: readonly Vec2[]) {
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  return { x: [Math.min(...xs), Math.max(...xs)], z: [Math.min(...zs), Math.max(...zs)] }
}

const near = (values: number[]) => values.map((v) => expect.closeTo(v, 6))
const from = (c: Vec2) => (p: Vec2) => Math.hypot(p.x - c.x, p.z - c.z)

describe('whole edge out (v43 W1)', () => {
  it('moves the whole edge to the face of a wall below that runs along part of it, overhanging past its end', () => {
    const doc = below({ half: [0, 0, 2, 0] })
    const outline = drawnOutline(doc, floor([P(0, 0), P(4, 0), P(4, 2), P(0, 2)]))
    expect(bounds(outline)).toEqual({ x: near([-REACH, 4]), z: near([-REACH, 2]) })
    expect(jogs(outline)).toEqual([])
  })

  it('leaves no step where a straight wall below turns into a curved one under the floor', () => {
    // The wall along x = 0 stops at (0, 1), where a quarter circle carries on in under the floor to (1, 0).
    const doc = below({ straight: [0, 4, 0, 1], curve: [0, 1, 1, 0] }, { curve: QUARTER })
    const outline = drawnOutline(doc, floor([P(0, -2), P(3, -2), P(3, 4), P(0, 4)]))
    expect(bounds(outline).x[0]).toBeCloseTo(-REACH, 6)
    const west = outline.filter((p) => p.x < -0.01)
    expect(west).toHaveLength(2)
    expect(Math.min(...west.map((p) => p.z))).toBeCloseTo(-2, 6)
    expect(jogs(outline)).toEqual([])
  })

  it('takes the face furthest out when several walls run along one edge', () => {
    const doc = below({ thick: [0, 0, 2, 0], thin: [2, 0, 4, 0] })
    doc.walls.thick.thickness = 0.3
    const outline = drawnOutline(doc, floor([P(0, 0), P(4, 0), P(4, 2), P(0, 2)]))
    expect(bounds(outline).z[0]).toBeCloseTo(-0.15, 6)
    expect(jogs(outline)).toEqual([])
  })
})

describe('what joins a moved edge without a real corner moves with it (v43 W2)', () => {
  // A floor whose south edge runs into a quarter circle (centre (3, 1)) and on up its east side to a square corner.
  const nodes = [P(0, 0), P(3, 0), P(4, 1), P(4, 3), P(0, 3)]
  const bulges = [0, QUARTER, 0, 0, 0]

  it('moves its curve out parallel, and the straight edge beyond it, up to the next real corner', () => {
    const doc = below({ south: [0, 0, 2, 0] })
    const outline = drawnOutline(doc, floor(nodes, bulges))
    const curve = outline.filter((p) => p.x > 3.01 && p.z < 0.99)
    expect(curve.length).toBeGreaterThan(10)
    for (const p of curve) expect(from(P(3, 1))(p)).toBeCloseTo(1 + REACH, 3)
    // The east edge moved with it; the north edge, past a square corner, is as drawn.
    expect(bounds(outline)).toEqual({ x: near([-REACH, 4 + REACH]), z: near([-REACH, 3]) })
    expect(jogs(outline)).toEqual([])
  })

  it('moves a curve over a curved wall below out to that wall’s face', () => {
    // The north edge bows out over a curved wall of the same curve (radius 2.5, centre (2, -0.5)), in a room of four walls.
    const doc = below({ arc: [4, 1, 0, 1], w: [0, 1, 0, 0], s: [0, 0, 4, 0], e: [4, 0, 4, 1] }, { arc: 1 })
    const outline = drawnOutline(doc, floor([P(0, 0), P(4, 0), P(4, 1), P(0, 1)], [0, 0, 1, 0]))
    const curve = outline.filter((p) => p.z > 1.2)
    expect(curve.length).toBeGreaterThan(10)
    for (const p of curve) expect(from(P(2, -0.5))(p)).toBeCloseTo(2.5 + REACH, 3)
    expect(jogs(outline)).toEqual([])
  })

  it('moves a floor with no real corner out evenly all round', () => {
    // A stadium: straight sides along z = 0 and z = 2, half circles of radius 1 at each end; a wall below the middle
    // of its south side.
    const doc = below({ middle: [1, 0, 3, 0] })
    const outline = drawnOutline(doc, floor([P(0, 0), P(4, 0), P(4, 2), P(0, 2)], [0, 1, 0, 1]))
    // Sampled, the curve's corners stand a hair (0.03 mm) past the true one.
    expect(bounds(outline)).toEqual({ x: [-1 - REACH, 5 + REACH].map((v) => expect.closeTo(v, 3)), z: near([-REACH, 2 + REACH]) })
    for (const p of outline.filter((q) => q.x > 4.01)) expect(from(P(4, 1))(p)).toBeCloseTo(1 + REACH, 3)
    expect(jogs(outline)).toEqual([])
  })

  it('leaves no step on a round floor touching a wall below at one point: it runs along none', () => {
    const doc = below({ tangent: [-1, 0, 1, 0] })
    const outline = drawnOutline(doc, floor([P(0, 0), P(0, 4)], [-2, -2]))
    for (const p of outline) expect(from(P(0, 2))(p)).toBeCloseTo(2, 6)
  })

  it('keeps the outline a simple ring where a hollow curve is tighter than the reach', () => {
    // An L whose inner corner is a 5 cm hollow curve; the edge into it runs along a wall below and moves 7.7 cm.
    const r = 0.05
    const doc = below({ inner: [1, 1, 4, 1] })
    const ell = [P(0, 0), P(4, 0), P(4, 1), P(1 + r, 1), P(1, 1 + r), P(1, 4), P(0, 4)]
    const outline = drawnOutline(doc, floor(ell, [0, 0, 0, r * (1 - Math.SQRT1_2) * -1, 0, 0, 0]))
    expect(isSimplePolygon(outline)).toBe(true)
    expect(jogs(outline)).toEqual([])
  })

  it('squares off the point where a moved edge meets a curve that comes back along it', () => {
    // A curve from (0, 2) down to (4, 0) (radius 5, centre (4, 5)) arrives along the south edge's line, heading back.
    const doc = below({ south: [0, 0, 3, 0] })
    const outline = drawnOutline(doc, floor([P(4, 0), P(0, 0), P(0, 2)], [0, 0, 5 - Math.sqrt(20)]))
    const moved = outline.filter((p) => p.z < -0.01)
    expect(moved.map((p) => p.z)).toEqual(near(moved.map(() => -REACH)))
    expect(Math.max(...moved.map((p) => p.x))).toBeCloseTo(4, 6)
    expect(isSimplePolygon(outline)).toBe(true)
    expect(jogs(outline)).toEqual([])
  })

  it('squares off a point both of whose edges move out, rather than leave them slanting to it', () => {
    const ring = floorOutline({ nodes: [P(4, 0), P(0, 0), P(0, 2)], bulges: [0, 0, 5 - Math.sqrt(20)] })
    const grown = grow(ring, () => REACH, true)
    const tip = grown.filter((p) => p.x > 3.99)
    // The curve's last chord turns 0.6° off the line, so its side of the end stands under a millimetre out.
    expect(tip.map((p) => p.x)).toEqual(tip.map(() => expect.closeTo(4, 2)))
    expect(tip.map((p) => Math.abs(p.z))).toEqual(tip.map(() => expect.closeTo(REACH, 3)))
    expect(grown.filter((p) => p.z < -0.01).map((p) => p.z)).toEqual(near(grown.filter((p) => p.z < -0.01).map(() => -REACH)))
    expect(isSimplePolygon(grown)).toBe(true)
  })

  it('leaves a floor touching no wall below as drawn', () => {
    const doc = below({ away: [10, 10, 12, 10] })
    const shape = floor(nodes, bulges)
    expect(bounds(drawnOutline(doc, shape))).toEqual({ x: near([0, 4]), z: near([0, 3]) })
  })
})

describe('what whole edges leave alone (v43 W3, W4)', () => {
  it('stops a millimetre inside a wall rising through its level, where the rest of its run moves out (W5)', () => {
    // The ground wall s carries the floor; t, on the same line, rises 6 m through the floor's level.
    const doc = below({ s: [0, 0, 4, 0], t: [4, 0, 8, 0] })
    doc.walls.t.height = 6
    const drawn = drawnOutline(doc, floor([P(0, 0), P(8, 0), P(8, 3), P(0, 3)]))
    // Along s: out whole to its face and 2 mm past.
    expect(pointInPolygon(P(2, -REACH + 0.0005), drawn)).toBe(true)
    // Along t: inside its outer face (z = -0.075), not on it or past it.
    expect(Math.min(...drawn.filter((p) => p.x > 4.01).map((p) => p.z))).toBeCloseTo(-WALL_THICKNESS / 2 + 0.001, 9)
  })

  it('stops inside a tall wall’s face measured from the wall, not from its own edge (W5, second review)', () => {
    // The floor's edge a centimetre outside the walls' line (along them within F2's 2 cm): t's face is still at -0.075.
    const doc = below({ s: [0, 0, 4, 0], t: [4, 0, 8, 0] })
    doc.walls.t.height = 6
    const off = drawnOutline(doc, floor([P(0, -0.01), P(8, -0.01), P(8, 3), P(0, 3)]))
    expect(Math.min(...off.filter((p) => p.x > 4.001).map((p) => p.z))).toBeGreaterThanOrEqual(-WALL_THICKNESS / 2 + 0.0009)
    // A short tall wall a degree and a half off the edge: inside its face at both of its ends.
    const slant = below({ s: [0, 0, 4, 0], t: [4, 0.015, 5, -0.015] })
    slant.walls.t.height = 6
    const drawn = drawnOutline(slant, floor([P(0, 0), P(5, 0), P(5, 3), P(0, 3)]))
    const face = (x: number) => 0.015 - 0.03 * (x - 4) - WALL_THICKNESS / 2
    for (const p of drawn.filter((q) => q.x > 4.001 && q.z < 0)) expect(p.z).toBeGreaterThanOrEqual(face(p.x) + 0.0009 - 1e-9)
  })

  it('a curve along a tall curved wall stays inside it; the straight run beside it moves out (W5)', () => {
    // A quarter-circle tall wall c joins the straight ground wall s with no corner, as on a rounded corner.
    const doc = below({ s: [0, 0, 4, 0], c: [4, 0, 5, 1] }, { c: QUARTER })
    doc.walls.c.height = 6
    const f = floor([P(0, 0), P(4, 0), P(5, 1), P(5, 3), P(0, 3)], [0, QUARTER, 0, 0, 0])
    const drawn = drawnOutline(doc, f)
    expect(pointInPolygon(P(2, -REACH + 0.0005), drawn)).toBe(true)
    // Every drawn point near the curve lies inside the wall's outer face: within 1 + 0.075 of its centre (4, 1).
    const near = drawn.filter((p) => p.x > 4.05 && p.z < 0.95)
    expect(near.length).toBeGreaterThan(3)
    for (const p of near) expect(Math.hypot(p.x - 4, p.z - 1)).toBeLessThanOrEqual(1 + WALL_THICKNESS / 2 - 0.0009)
  })

  const ringOf = (outline: readonly Vec2[]) => [outline.map((p) => [p.x, p.z] as [number, number])]
  const overlap = (a: readonly Vec2[], b: readonly Vec2[]) =>
    polygonClipping.intersection(ringOf(a), ringOf(b)).reduce((sum, polygon) => sum + Math.abs(signedArea(polygon[0].map(([x, z]) => P(x, z)))), 0)

  it('never moves an edge out over another floor at its height (W4)', () => {
    const doc = below({ s: [0, 0, 2, 0] })
    const a = { ...floor([P(0, 0), P(8, 0), P(8, 3), P(0, 3)]), id: 'a' }
    const b = { ...floor([P(4, -3), P(8, -3), P(8, 0), P(4, 0)]), id: 'b' }
    doc.floors = { a, b }
    const drawn = drawnOutline(doc, a)
    expect(overlap(drawn, b.nodes)).toBeLessThan(1e-9)
    // Where b does not lie, the edge still moves out whole past the wall's end.
    expect(drawn.filter((p) => p.x < 3.99 && p.z < 0).map((p) => p.z)).toEqual(near(drawn.filter((p) => p.x < 3.99 && p.z < 0).map(() => -REACH)))
    expect(Math.min(...drawn.filter((p) => p.x < 3.99).map((p) => p.z))).toBeCloseTo(-REACH, 6)
  })

  it('finds a large floor beside it whose points all lie far off (W4, review)', () => {
    const doc = below({ s: [0, 0, 2, 0] })
    const a = { ...floor([P(0, 0), P(2, 0), P(2, 3), P(0, 3)]), id: 'a' }
    const b = { ...floor([P(-10, -10), P(10, -10), P(10, 0), P(-10, 0)]), id: 'b' }
    doc.floors = { a, b }
    expect(overlap(drawnOutline(doc, a), b.nodes)).toBeLessThan(1e-9)
  })

  it('is not cut by a floor that is not drawn: hidden through its repeat (W4, review)', () => {
    const doc = below({ s: [0, 0, 2, 0] })
    const a = { ...floor([P(0, 0), P(8, 0), P(8, 3), P(0, 3)]), id: 'a' }
    const b = { ...floor([P(4, -3), P(8, -3), P(8, 0), P(4, 0)]), id: 'b' }
    doc.floors = { a, b }
    doc.repeats = { r: { id: 'r', members: [{ kind: 'floor', id: 'b' }], along: { x: 0, y: 0, z: 10 }, count: 1, hidden: true } }
    // Where b would lie, a still reaches the wall's face: b is not drawn.
    expect(pointInPolygon(P(6, -0.04), drawnOutline(doc, a))).toBe(true)
  })

  it('sees a floor added to the same floors in place (W4, second review)', () => {
    const doc = below({ s: [0, 0, 2, 0] })
    const a = { ...floor([P(0, 0), P(8, 0), P(8, 3), P(0, 3)]), id: 'a' }
    doc.floors = { a }
    expect(pointInPolygon(P(6, -0.04), drawnOutline(doc, a))).toBe(true)
    doc.floors.b = { ...floor([P(4, -3), P(8, -3), P(8, 0), P(4, 0)]), id: 'b' }
    expect(pointInPolygon(P(6, -0.04), drawnOutline(doc, a))).toBe(false)
  })

  it('moves out over a floor on another level, or one raised off the level, as before (W4)', () => {
    const doc = below({ s: [0, 0, 2, 0] })
    const a = { ...floor([P(0, 0), P(8, 0), P(8, 3), P(0, 3)]), id: 'a' }
    const raised = { ...floor([P(4, -3), P(8, -3), P(8, 0), P(4, 0)]), id: 'b', height: 0.6 }
    doc.floors = { a, b: raised }
    expect(bounds(drawnOutline(doc, a)).z[0]).toBeCloseTo(-REACH, 6)
    expect(drawnOutline(doc, a).filter((p) => p.z < -0.01)).toHaveLength(2)
  })

  it('keeps a slot drawn into a floor open when its sides move out into each other (W3)', () => {
    // A pocket reached through a 10 cm slot, walls below along both sides of the slot.
    const doc = below({ w: [1.45, 2.5, 1.45, 3], e: [1.55, 2.5, 1.55, 3] })
    const keyhole = floor([P(0, 0), P(3, 0), P(3, 3), P(1.55, 3), P(1.55, 2.5), P(1.8, 2.5), P(1.8, 1), P(1.2, 1), P(1.2, 2.5), P(1.45, 2.5), P(1.45, 3), P(0, 3)])
    expect(pointInPolygon(P(1.5, 1.5), drawnOutline(doc, keyhole))).toBe(false)
  })

  it('reads a 45° corner as a real corner wherever it is drawn (W2)', () => {
    for (const leg of [0.15, 0.35, 1.1]) {
      const doc = below({ s: [0, 0, 4, 0] })
      const drawn = drawnOutline(doc, floor([P(0, 0), P(4, 0), P(4 + leg, leg), P(4 + leg, 3), P(0, 3)]))
      // The south edge reaches the wall's face; the east edge, over no wall, stays where it is drawn.
      expect(Math.min(...drawn.filter((p) => p.x < 3.9).map((p) => p.z))).toBeCloseTo(-REACH, 6)
      expect(Math.max(...drawn.filter((p) => p.z > leg + 0.2).map((p) => p.x))).toBeCloseTo(4 + leg, 6)
    }
  })

  it('leaves room slabs and pits as before: no square end at a sharp point unless asked (W3)', () => {
    // A 12° point moved out evenly, and a 6.9° one moved in: one point each, the ring simple.
    const thin = [P(0, 0), P(1, -0.105), P(1, 0.105)]
    expect(grow(thin, () => 0.002)).toHaveLength(3)
    const sharp = [P(0, 0), P(10, 0.6), P(10, -0.6)]
    const inward = grow(sharp, () => -0.073)
    expect(inward).toHaveLength(3)
    expect(isSimplePolygon(inward)).toBe(true)
    const mixed = grow([P(0, 0), P(6, 0), P(6, 0.3)], (i) => [-0.073, 0.077, 0][i])
    expect(isSimplePolygon(mixed)).toBe(true)
  })
})
