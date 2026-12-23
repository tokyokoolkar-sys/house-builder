// R2 review fixes: every consumer of a pitched roof reads the faces it is really built on (SPEC R2 rules P4, P8): the
// effective move of each edge after the shallow-corner rule, and none at all when the roof falls back to its drawn
// outline. Plus the shallow-corner rule at exactly 45 degrees, the walker's reach round a rotated corner, and a
// duplicate node.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { addShapePoint } from '../../scene/placing/addPoint'
import * as walk from '../../scene/walk/meets'
import { sideArrow, wedgeArrow } from './arrows'
import { beamsOf } from './beams'
import { closingError } from './draft'
import { pitchedEdgeFaces } from './pitchedFaces'
import { faceMoves } from './outline'
import { raisedRuns } from './raised'
import { defaultBeams } from './roofCeiling'
import { eaveSupports, flatSupportsOf, roofFacesOf } from './roofEdges'
import { drawnStyle, pitchedPiecesOf, roofGeometry } from './roofGeometry'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })

function roofOf(style: RoofShape['style'], nodes: Vec2[], overhang: number, patch: Partial<RoofShape> = {}): RoofShape {
  return {
    id: 'r',
    levelId: 'ground',
    nodes: nodes.map((p) => ({ ...p })),
    bulges: nodes.map(() => 0),
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => overhang),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...(style === 'shed' ? { highEdge: 1 } : {}),
    ...patch,
  }
}

/** A house with a wall under each edge (null: none there), its thickness and how far its body sits off the line, outward. */
function houseUnder(roof: RoofShape, walls: ({ thickness: number; offset?: number } | null)[]): HouseDoc {
  const doc = emptyDoc()
  roof.nodes.forEach((a, i) => {
    const w = walls[i]
    if (!w) return
    const b = roof.nodes[(i + 1) % roof.nodes.length]
    doc.walls['w' + i] = {
      id: 'w' + i,
      levelId: 'ground',
      a: { ...a },
      b: { ...b },
      bulge: 0,
      thickness: w.thickness,
      ...(w.offset ? { offset: w.offset } : {}),
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    } as Wall
  })
  doc.roofs.r = roof
  return doc
}

const centred = (thickness: number) => ({ thickness })

/** Edge i's unit normal out of the outline, and how far out of the edge's line a point lies. */
function edgeOut(nodes: readonly Vec2[], i: number) {
  const a = nodes[i]
  const b = nodes[(i + 1) % nodes.length]
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  let twice = 0
  nodes.forEach((p, k) => (twice += p.x * nodes[(k + 1) % nodes.length].z - nodes[(k + 1) % nodes.length].x * p.z))
  const way = twice > 0 ? 1 : -1
  const out = { x: (way * (b.z - a.z)) / len, z: (-way * (b.x - a.x)) / len }
  return { out, outBy: (p: Vec2) => (p.x - a.x) * out.x + (p.z - a.z) * out.z }
}

/** How far out of edge i's drawn line the roof as built reaches: its slope faces' furthest corner. */
function builtReach(doc: HouseDoc, roof: RoofShape, i: number): number {
  const pieces = pitchedPiecesOf(roof, levelTop(doc, roof.levelId), roofFacesOf(doc, roof))!
  const { outBy } = edgeOut(roof.nodes, i)
  return Math.max(...pieces.faces.flatMap((face) => face.polygon.map(outBy)))
}

const regular = (sides: number, radius: number): Vec2[] =>
  Array.from({ length: sides }, (_, k) => at(radius * Math.cos((2 * Math.PI * k) / sides), radius * Math.sin((2 * Math.PI * k) / sides)))

/** The arrows and the roof as built agree: each side arrow and wedge stands on the eave of the built roof. */
function expectArrowsOnBuiltEaves(doc: HouseDoc, roof: RoofShape, edges: readonly number[]) {
  const base = levelTop(doc, roof.levelId) + roof.baseOffset
  const supports = eaveSupports(doc, roof)
  const faces = roofFacesOf(doc, roof)
  for (const i of edges) {
    const real = builtReach(doc, roof, i)
    expect(roof.overhangs[i] + supports[i]).toBeCloseTo(real, 9)
    for (const spec of [sideArrow(roof, i, base, supports[i], faces), wedgeArrow(roof, i, base, supports[i], faces)]) {
      expect(edgeOut(roof.nodes, i).outBy(spec!.at)).toBeCloseTo(real, 9)
    }
  }
}

/** The roof's mesh as RoofMeshes builds it against roofSurfaceAt: a ray straight down meets its top first, its underside last. */
function expectMeshOnSurface(doc: HouseDoc, roof: RoofShape, points: readonly Vec2[]) {
  const geometry = roofGeometry(roof, levelTop(doc, roof.levelId), false, flatSupportsOf(doc, roof), raisedRuns(doc, roof), [], roofFacesOf(doc, roof))
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }))
  const ray = new Raycaster()
  let inside = 0
  for (const p of points) {
    ray.set(new Vector3(p.x, 50, p.z), new Vector3(0, -1, 0))
    const heights = ray.intersectObject(mesh, false).map((hit) => hit.point.y)
    const surface = roofSurfaceAt(doc, roof, p)
    if (!surface) {
      expect(heights).toEqual([])
      continue
    }
    inside++
    expect(Math.abs(heights[0] - surface.top)).toBeLessThan(1e-6)
    expect(Math.abs(heights[heights.length - 1] - surface.under)).toBeLessThan(1e-6)
  }
  expect(inside).toBeGreaterThan(0)
}

describe('every consumer reads the effective face per edge, after the shallow-corner rule (P4)', () => {
  beforeEach(() => useUI.setState({ toasts: [] }))

  // One long edge split by a node: edges 0 and 1 are on one line, so edge 1 takes edge 0's larger move.
  const split = [at(0, 0), at(3, 0), at(6, 0), at(6, 4), at(0, 4)]
  const roof = roofOf('hip', split, 0.3)
  const doc = houseUnder(roof, [centred(0.3), centred(0.15), centred(0.15), centred(0.15), centred(0.15)])

  it('a hip edge on a 0.15 wall in line with a 0.30 one: its eave is 0.45 out, and the arrows say so', () => {
    expect(builtReach(doc, roof, 1)).toBeCloseTo(0.45, 9)
    expect(eaveSupports(doc, roof)).toEqual([0.15, 0.15, 0.075, 0.075, 0.075].map((s, i) => (i < 2 ? expect.closeTo(s, 12) : s)))
    expectArrowsOnBuiltEaves(doc, roof, [0, 1, 2, 3, 4])
  })

  it('Add point reaches out past that eave, 0.3 beyond 0.45', () => {
    useHouse.getState().load(structuredClone(doc))
    expect(addShapePoint('roof', 'r', at(4.5, -(0.45 + 0.3 + 0.01)))).toBe(false)
    expect(addShapePoint('roof', 'r', at(4.5, -(0.45 + 0.3 - 0.03)))).toBe(true)
    expect(useHouse.getState().doc.roofs.r.nodes).toHaveLength(6)
  })

  it('a 12-sided hip with one 0.60 wall: every edge takes its move, and every eave is 0.6 out', () => {
    const ring = roofOf('hip', regular(12, 4), 0.3)
    const house = houseUnder(ring, ring.nodes.map((_, i) => centred(i === 0 ? 0.6 : 0.15)))
    eaveSupports(house, ring).forEach((s) => expect(s).toBeCloseTo(0.3, 12))
    ring.nodes.forEach((_, i) => expect(builtReach(house, ring, i)).toBeCloseTo(0.6, 9))
    expectArrowsOnBuiltEaves(house, ring, ring.nodes.map((_, i) => i))
  })
})

describe('a roof that falls back to its drawn outline (P8): every consumer reads it so', () => {
  afterEach(() => vi.restoreAllMocks())

  // A U: the notch is 0.4 wide, its sides on 0.60 walls move 0.225 each, so the face outline folds over itself.
  const notched = [at(0, 0), at(6, 0), at(6, 4), at(3.2, 4), at(3.2, 2), at(2.8, 2), at(2.8, 4), at(0, 4)]

  for (const style of ['hip', 'mansard'] as const) {
    it(style + ' with a 0.4 m notch on 0.60 walls: the arrows, eaveSupports and the surface agree with the drawn mesh', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const roof = roofOf(style, notched, 0.3, style === 'mansard' ? { breakHeight: 1.5, pitchDegUpper: 20, pitchDeg: 60, pitchDegB: 60 } : {})
      const doc = houseUnder(roof, notched.map(() => centred(0.6)))
      expect(pitchedEdgeFaces(doc, roof)[0].outer).toBeCloseTo(0.3, 9)
      // Drawn as it always was: on half a plain wall everywhere.
      expect(eaveSupports(doc, roof)).toEqual(notched.map(() => 0.075))
      expect(builtReach(doc, roof, 0)).toBeCloseTo(0.375, 9)
      expectArrowsOnBuiltEaves(doc, roof, [0, 1, 7])
      const points = Array.from({ length: 81 }, (_, k) => at(-0.5 + (7 * (k % 9)) / 8, -0.5 + (5 * Math.floor(k / 9)) / 8))
      expectMeshOnSurface(doc, roof, points)
    })
  }

  it('Add point reaches out from the drawn roof\'s eave, not the rejected face outline', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const roof = roofOf('hip', notched, 0.3)
    useHouse.getState().load(structuredClone(houseUnder(roof, notched.map(() => centred(0.6)))))
    expect(addShapePoint('roof', 'r', at(1.5, -(0.375 + 0.3 + 0.05)))).toBe(false)
  })

  it('beams on a shed that falls back lie on its drawn outline, as on plain walls', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    // A narrow shed whose long walls stand wholly inside its lines: each long edge moves in 0.075, more than half its
    // width, so its face outline turns inside out.
    const narrow = [at(0, 0), at(6, 0), at(6, 0.1), at(0, 0.1)]
    const roof = roofOf('shed', narrow, 0.3, { highEdge: 0, beams: defaultBeams() })
    const inward = { thickness: 0.2, offset: -0.1 }
    const doc = houseUnder(roof, [inward, null, inward, null])
    expect(pitchedEdgeFaces(doc, roof)[0].outer).toBeCloseTo(0, 9)
    const plain = houseUnder(roof, [null, null, null, null])
    const top = levelTop(doc, roof.levelId)
    expect(JSON.parse(JSON.stringify(pitchedPiecesOf(roof, top, roofFacesOf(doc, roof))))).toEqual(JSON.parse(JSON.stringify(pitchedPiecesOf(roof, top))))
    expect(beamsOf(doc, roof)).toEqual(beamsOf(plain, roof))
    expect(eaveSupports(doc, roof)).toEqual(narrow.map(() => 0.075))
  })
})

describe('the shallow-corner rule at exactly 45 degrees (P4)', () => {
  it('a regular octagon hip on walls alternating 0.15 and 0.60: every 0.60 edge moves 0.225, every 0.15 edge none', () => {
    const roof = roofOf('hip', regular(8, 4), 0.3)
    const doc = houseUnder(roof, roof.nodes.map((_, i) => centred(i % 2 ? 0.6 : 0.15)))
    const moves = faceMoves(roof.nodes, pitchedEdgeFaces(doc, roof))!
    moves.forEach((move, i) => expect(move).toBeCloseTo(i % 2 ? 0.225 : 0, 9))
  })
})

describe('the walker meets a pitched roof out to its eave tips', () => {
  // A square hip turned 45 degrees on centred 0.30 walls, overhang 1: the eave tip at the left node lies
  // (1 + 0.15) * sqrt 2 out along -x. Its size puts a row of the walker's squares on the tip's line.
  const reach = (1 + 0.15) * Math.SQRT2 + 0.1
  const h = 4.5 + 0.125 - reach
  const roof = roofOf('hip', [at(0, -h), at(h, 0), at(0, h), at(-h, 0)], 1)
  const doc = houseUnder(roof, roof.nodes.map(() => centred(0.3)))

  it('reads each roof out to (largest overhang + largest outer face) * sqrt 2 + 0.1', () => {
    expect((walk as Record<string, unknown>).roofReach).toBeTypeOf('function')
    const roofReach = (walk as unknown as { roofReach: (doc: HouseDoc, roof: RoofShape) => number }).roofReach
    expect(roofReach(doc, roof)).toBeCloseTo(reach, 9)
  })

  it('stops the walker at the eave tip, beyond 1.6 m from the node', () => {
    const tip = -h - 1.15 * Math.SQRT2
    expect(roofSurfaceAt(doc, roof, at(tip + 0.02, 0))).not.toBeNull()
    const probe = at(-h - 1.61, 0)
    const { blockers } = walk.meetings(doc)
    expect(blockers.some((b) => b.minX <= probe.x && probe.x <= b.maxX && b.minZ <= probe.z && probe.z <= b.maxZ)).toBe(true)
  })
})

describe('a duplicate node (a zero-length edge)', () => {
  it('never reaches a pitched builder: closingError refuses it and drawnStyle draws it flat, so no faces are read', () => {
    const doubled = [at(0, 0), at(6, 0), at(6, 0), at(6, 4), at(0, 4)]
    for (const style of ['hip', 'mansard'] as const) {
      expect(closingError(doubled, style)).not.toBeNull()
      const roof = roofOf(style, doubled, 0.3)
      expect(drawnStyle(roof)).toBe('flat')
      expect(roofFacesOf(houseUnder(roof, doubled.map(() => centred(0.3))), roof)).toBeUndefined()
    }
    const four = [at(0, 0), at(6, 0), at(6, 0), at(0, 4)]
    for (const style of ['gable', 'shed', 'butterfly'] as const) {
      expect(closingError(four, style)).not.toBeNull()
      expect(drawnStyle(roofOf(style, four, 0.3))).toBe('flat')
    }
  })
})
