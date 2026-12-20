// v46 phase A (SPEC v46 rules 3-9): floors and flat roofs with Smooth points: every reader draws the curves through
// them; points added, deleted and mirrored keep their Smooth per point; a pitched roof draws Sharp.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { extractGroup, insertClip } from '../../core/group'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { addShapePoint } from '../../scene/placing/addPoint'
import { alongEdge } from '../railings/railingFollow'
import { roofGeometry } from '../roofs/roofGeometry'
import { drawnRoof, resolveSmooth } from '../roofs/smoothPoints'
import { flatRoofOutline } from '../roofs/surface'
import { snapTargets } from '../snapping/objectSnap'
import { arcOf } from '../walls/arc'
import { drawnFloor, floorOutline, isCurvedFloor, isFloorOutline } from './floorOutline'
import { drawnOutline } from './flush'

const P = (x: number, z: number): Vec2 => ({ x, z })
const SQUARE = [P(0, 0), P(4, 0), P(4, 4), P(0, 4)]

const floor = (smooth?: boolean[], nodes: Vec2[] = SQUARE, bulges?: number[]): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: nodes.map((p) => ({ ...p })),
  ...(bulges ? { bulges } : {}),
  ...(smooth ? { smooth } : {}),
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
})

const roof = (smooth?: boolean[], overhangs = [0.1, 0.1, 0.1, 0.1], style: RoofShape['style'] = 'flat'): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: SQUARE.map((p) => ({ ...p })),
  bulges: [0, 0, 0, 0],
  ...(smooth ? { smooth } : {}),
  style,
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs,
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' },
  ends: { kind: 'plaster', color: 'chalk' },
})

function house(parts: { floor?: FloorShape; roof?: RoofShape }): HouseDoc {
  const doc = emptyDoc()
  if (parts.floor) doc.floors.f = parts.floor
  if (parts.roof) doc.roofs.r = parts.roof
  return doc
}

/** The largest turn, in degrees, between one sampled segment and the next within `radius` of p. */
function sharpestTurnNear(ring: readonly Vec2[], p: Vec2, radius: number): number {
  let worst = 0
  for (let i = 0; i < ring.length; i++) {
    const [a, b, c] = [ring[(i - 1 + ring.length) % ring.length], ring[i], ring[(i + 1) % ring.length]]
    if (Math.hypot(b.x - p.x, b.z - p.z) > radius) continue
    const turn = Math.abs(Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)))
    worst = Math.max(worst, (turn * 180) / Math.PI)
  }
  return worst
}

const onRing = (p: Vec2, ring: readonly Vec2[]) => ring.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-9)

describe('a floor with Smooth points', () => {
  it('is curved, valid, and drawn through every stored point, flowing at its Smooth ones', () => {
    const f = floor([false, true, false, true])
    expect(isCurvedFloor(f)).toBe(true)
    expect(isFloorOutline(f)).toBe(true)
    const ring = floorOutline(f)
    for (const p of SQUARE) expect(onRing(p, ring)).toBe(true)
    // At most a sample's turn (3°) where the curve flows; the Sharp corners still turn.
    expect(sharpestTurnNear(ring, SQUARE[1], 1e-6)).toBeLessThan(4)
    expect(sharpestTurnNear(ring, SQUARE[3], 1e-6)).toBeLessThan(4)
    // With one Smooth point, its Sharp neighbour keeps its corner (on the square above, symmetry happens to smooth it).
    const one = floorOutline(floor([false, true, false, false]))
    expect(sharpestTurnNear(one, SQUARE[1], 1e-6)).toBeLessThan(4)
    expect(sharpestTurnNear(one, SQUARE[0], 1e-6)).toBeGreaterThan(30)
  })

  it('draws and walks the same outline on an empty lot', () => {
    const f = floor([true, true, true, true])
    expect(drawnOutline(house({ floor: f }), f)).toEqual(floorOutline(f))
    expect(Math.abs(signedArea(floorOutline(f)))).toBeGreaterThan(16)
  })

  it('as drawn (drawnFloor) is the same curve as arcs of its own, with no Smooth point left', () => {
    const f = floor([true, false, false, true])
    const drawn = drawnFloor(f)
    expect(drawn.smooth).toBeUndefined()
    expect(drawn.nodes.length).toBe(5)
    expect(floorOutline(drawn)).toEqual(floorOutline(f))
    expect(drawnFloor(floor())).toEqual(floor())
  })

  it('is refused where the curves through its Smooth points cross', () => {
    // A thin notch: the curves through its Smooth inner points swing across it.
    const nodes = [P(0, 0), P(6, 0), P(6, 4), P(3.2, 4), P(3.2, 0.5), P(2.8, 0.5), P(2.8, 4), P(0, 4)]
    expect(isFloorOutline(floor(undefined, nodes))).toBe(true)
    expect(isFloorOutline(floor(nodes.map(() => true), nodes))).toBe(false)
  })
})

describe('a flat roof with Smooth points', () => {
  it('pushes each drawn arc out by its own stored edge\'s overhang, as a roof drawn with those arcs would be', () => {
    const r = roof([false, false, true, false], [0.3, 0, 0.5, 0.1])
    const drawn = drawnRoof(r)
    expect(drawn.nodes).toHaveLength(4)
    expect(drawn.overhangs).toEqual([0.3, 0, 0.5, 0.1])
    const both = roof([false, false, true, true], [0.3, 0, 0.5, 0.1])
    const resolved = resolveSmooth(both.nodes, both.bulges, both.smooth)
    expect(resolved.edge).toEqual([0, 1, 2, 2, 3])
    expect(drawnRoof(both).overhangs).toEqual([0.3, 0, 0.5, 0.5, 0.1])
    // The same slab as a Sharp roof stored with those very arcs.
    const sharp: RoofShape = { ...drawnRoof(both) }
    expect(flatRoofOutline(house({ roof: both }), both)).toEqual(flatRoofOutline(house({ roof: sharp }), sharp))
  })

  it('a pitched roof keeps its Smooth points but draws as if it had none', () => {
    const pitched = roof([true, true, true, true], undefined, 'hip')
    expect(drawnRoof(pitched)).toBe(pitched)
    const plain = roof(undefined, undefined, 'hip')
    const a = roofGeometry(pitched).getAttribute('position').array
    const b = roofGeometry(plain).getAttribute('position').array
    expect(Array.from(a)).toEqual(Array.from(b))
  })
})

describe('points added and deleted keep Smooth per point', () => {
  beforeEach(() => {
    useHouse.getState().load(house({ floor: floor([false, true, false, false]), roof: roof([false, true, false, false]) }))
  })

  it('a point added on an edge with a Smooth end is Smooth; between two Sharp points, Sharp', () => {
    // Edge 0 (0,0)-(4,0) ends at the Smooth point 1; its curve bows out (−z), so click on it.
    const curve = resolveSmooth(SQUARE, [0, 0, 0, 0], [false, true, false, false])
    const bow = arcOf({ a: curve.nodes[0], b: curve.nodes[1], bulge: curve.bulges[0] })!
    const mid = { x: bow.center.x + bow.radius * Math.cos(bow.startAngle + bow.sweep / 2), z: bow.center.z + bow.radius * Math.sin(bow.startAngle + bow.sweep / 2) }
    expect(addShapePoint('floor', 'f', mid)).toBe(true)
    expect(useHouse.getState().doc.floors.f.smooth).toEqual([false, true, true, false, false])
    // Edge 3 now runs (0,4)-(0,0), both Sharp: the new point is Sharp.
    expect(addShapePoint('floor', 'f', P(0, 2))).toBe(true)
    expect(useHouse.getState().doc.floors.f.smooth).toEqual([false, true, true, false, false, false])
    expect(addShapePoint('roof', 'r', mid)).toBe(true)
    expect(useHouse.getState().doc.roofs.r.smooth).toEqual([false, true, true, false, false])
  })

  it('a point deleted takes its Smooth with it; none left, none stored', () => {
    const { deleteShapeNode } = useHouse.getState()
    useHouse.getState().load(house({ floor: floor([false, true, false, false, false], [P(0, 0), P(4, 0), P(4, 4), P(2, 5), P(0, 4)]), roof: roof([false, true, false, false]) }))
    expect(deleteShapeNode('floor', 'f', 0)).toBe(true)
    expect(useHouse.getState().doc.floors.f.smooth).toEqual([true, false, false, false])
    expect(deleteShapeNode('floor', 'f', 0)).toBe(true)
    expect(useHouse.getState().doc.floors.f.smooth).toBeUndefined()
    expect(deleteShapeNode('roof', 'r', 1)).toBe(true)
    expect(useHouse.getState().doc.roofs.r.smooth).toBeUndefined()
  })
})

describe('Smooth with the group, railings and snapping', () => {
  it('a mirrored floor keeps each point\'s Smooth with that point, and draws the mirror image', () => {
    const doc = house({ floor: floor([false, true, false, false]) })
    const clip = extractGroup(doc, [{ kind: 'floor', id: 'f' }]).clip
    const result = insertClip(doc, clip, { centre: P(2, 2), mirror: 'x' }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    const mirrored = result.doc.floors.f
    const at = mirrored.nodes.findIndex((p) => Math.hypot(p.x - 0, p.z - 0) < 1e-9)
    // (4, 0) is Smooth; mirrored across x = 2 it is (0, 0).
    expect(mirrored.smooth?.[at]).toBe(true)
    expect(mirrored.smooth?.filter(Boolean)).toHaveLength(1)
    const flip = (p: Vec2) => P(4 - p.x, p.z)
    const ring = floorOutline(mirrored)
    for (const p of floorOutline(floor([false, true, false, false]))) expect(ring.some((q) => Math.hypot(q.x - flip(p).x, q.z - flip(p).z) < 1e-6)).toBe(true)
  })

  it('a railing linked to an edge with a Smooth end follows the drawn curve from its point to the next', () => {
    const doc = house({ floor: floor([false, true, true, false]) })
    const edge = alongEdge(doc, { kind: 'floor', id: 'f', edge: 1 })!
    expect(edge.nodes[0]).toEqual(SQUARE[1])
    expect(edge.nodes[edge.nodes.length - 1]).toEqual(SQUARE[2])
    const ring = floorOutline(doc.floors.f)
    for (const p of edge.nodes) expect(ring.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1e-9)).toBe(true)
    // Two Smooth ends: drawn as two arcs, so more than one straight run.
    expect(edge.nodes.length).toBeGreaterThan(3)
  })

  it('snapping offers the drawn curves of a floor that stores no bend', () => {
    const doc = house({ floor: floor([true, true, true, true]) })
    const targets = snapTargets(doc, 'ground').filter((t) => t.owner === 'f')
    expect(targets.filter((t) => t.kind === 'arc').length).toBe(8)
    expect(targets.filter((t) => t.kind === 'point' && t.mark === 'corner')).toHaveLength(4)
    expect(pointInPolygon(P(2, 2), floorOutline(doc.floors.f))).toBe(true)
  })
})
