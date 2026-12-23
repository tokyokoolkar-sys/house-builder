// v51 phase 5, the cases a review of rules 14 to 17 found wrong, each at its smallest, and random roofs at random taller
// walls: every solid closed (a skylight cuts nothing else), and the surface that walls and the walker read the mesh as drawn.
import { describe, expect, it } from 'vitest'
import '../../core/pick'
import { levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, RoofStyle, Vec2, Wall } from '../../core/types'
import { docWith, wall } from '../walls/testDocs'
import { beamsOf } from './beams'
import { turned } from './lowerRoofSweep.cases'
import { asMansard } from './mansard'
import { columnsOf, openEdges } from './meshChecks'
import { raisedRuns } from './raised'
import { newRoof } from './room'
import { roofFacesOf } from './roofEdges'
import { roofCutPieces, roofGeometry } from './roofGeometry'
import { roofSurfaces } from './surface'
import { toolChoices } from './toolChoices'

/** A wall from (x, z) to (x, z), of the level above unless it says otherwise. */
type Line = readonly [number, number, number, number, Partial<Wall>?]
type Corners = readonly (readonly [number, number])[]
interface House {
  nodes?: Corners
  cone?: { x: number; z: number; r: number }
  style: RoofStyle
  overhang?: number | readonly number[]
  patch?: Partial<RoofShape>
  walls: readonly Line[]
  angle?: number
}

function house({ nodes = [], cone, style, overhang = 0.3, patch = {}, walls, angle = 0 }: House): HouseDoc {
  const doc = docWith({})
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
  walls.forEach(([ax, az, bx, bz, more], i) => {
    const [a, b] = [turned({ x: ax, z: az }, angle), turned({ x: bx, z: bz }, angle)]
    doc.walls[`t${i}`] = { ...wall(`t${i}`, [a.x, a.z, b.x, b.z]), levelId: 'l1', ...more }
  })
  const round = cone && [{ x: cone.x - cone.r, z: cone.z }, { x: cone.x + cone.r, z: cone.z }]
  const points = (round ?? nodes.map(([x, z]) => ({ x, z }))).map((p) => turned(p, angle))
  const made = newRoof('r', { nodes: points, bulges: points.map(() => cone?.r ?? 0) }, { ...toolChoices(), levelId: 'ground', style })
  doc.roofs.r = { ...(style === 'mansard' ? asMansard(made) : made), overhangs: points.map((_, i) => (typeof overhang === 'number' ? overhang : overhang[i])), ...patch }
  return doc
}

const bareOf = (doc: HouseDoc): HouseDoc => ({ ...doc, walls: {} })
const meshOf = (doc: HouseDoc) => roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, doc.roofs.r), [], roofFacesOf(doc, doc.roofs.r))
/** How many sides of its solids the cutter would refuse. */
const open = (doc: HouseDoc) => roofCutPieces(doc.roofs.r, meshOf(doc), levelTop(doc, 'ground'), raisedRuns(doc, doc.roofs.r), [], roofFacesOf(doc, doc.roofs.r)).reduce((sum, { solid }) => sum + openEdges(solid), 0)

/** Seeded, so a failure comes again. */
function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Where the mesh as drawn is not the surface, at `count` places about the roof; not told of within a hair of a rim. */
function apart(doc: HouseDoc, count: number, next: () => number, tolerance = 2e-3) {
  const [mesh, surface] = [meshOf(doc), roofSurfaces(doc, doc.roofs.r)]
  const column = columnsOf(mesh)
  mesh.computeBoundingBox()
  const { min, max } = mesh.boundingBox!
  const wrong: unknown[] = []
  for (let i = 0; i < count; i++) {
    const p = { x: min.x + next() * (max.x - min.x), z: min.z + next() * (max.z - min.z) }
    const [at, drawn] = [surface(p), column(p)]
    if (at && drawn && Math.abs(at.top - drawn.top) <= tolerance && Math.abs(at.under - drawn.under) <= tolerance) continue
    if (!at && !drawn) continue
    const about = [-4e-3, 0, 4e-3].flatMap((dx) => [-4e-3, 0, 4e-3].map((dz) => ({ x: p.x + dx, z: p.z + dz })))
    const rim = new Set(about.flatMap((q) => [surface(q) === null, column(q) === null])).size > 1
    if (!rim) wrong.push([p, at, drawn])
  }
  return wrong
}

const RECT: Corners = [[-5, 0], [0, 0], [0, 6], [-5, 6]]
const BLOCK: readonly Line[] = [[0, 0, 0, 6], [0, 6, 5, 6], [5, 6, 5, 0], [5, 0, 0, 0]]

describe('a roof at taller walls, where a review found it wrong', () => {
  it.each([0.1, 0.15, 0.3, 0.6])('keeps its ridge beam up where a wall %f m thick stands across the end of the ridge', (thickness) => {
    for (const overhang of [0, 0.3]) {
      const doc = house({ nodes: RECT, style: 'gable', overhang, patch: { ridgeAlongFirstEdge: true, beams: { spacing: 0.4, size: 0.1, finish: { kind: 'wood', color: 'sand' } } }, walls: [[0, 1.7, 0, 4.1, { thickness }]] })
      const [now, was] = [beamsOf(doc, doc.roofs.r), beamsOf(bareOf(doc), doc.roofs.r)]
      const lowest = (beams: typeof now) => Math.min(...beams.flatMap(({ a, b }) => [a.y, b.y]))
      expect(lowest(now)).toBeGreaterThan(lowest(was) - 1e-3)
      const [ridge] = now.filter(({ a, b }) => Math.abs(a.z - 3) < 1e-6 && Math.abs(b.z - 3) < 1e-6)
      expect([ridge.a.x, ridge.b.x].sort((p, q) => p - q)[1]).toBeCloseTo(-Math.max(thickness / 2, overhang), 4)
    }
  })

  it('stops at the face of each of two walls end to end, the thin one and the thick one, along part of the edge and all of it', () => {
    for (const walls of [[[0, 1, 0, 4], [0, 4, 0, 5, { thickness: 0.4 }]], [[0, 0, 0, 4], [0, 4, 0, 6, { thickness: 0.4 }]]] as Line[][])
      for (const style of ['hip', 'shed', 'gable'] as const) {
        const doc = house({ nodes: RECT, style, patch: { pitchDeg: 20, pitchDegB: 20 }, walls })
        const surface = roofSurfaces(doc, doc.roofs.r)
        const reaches = (x: number, z: number) => surface({ x, z }) !== null
        expect([reaches(-0.076, 2.5), reaches(-0.074, 2.5), reaches(-0.201, 4.6), reaches(-0.199, 4.6)]).toEqual([true, false, true, false])
        expect(open(doc)).toBe(0)
        expect(apart(doc, 200, random(3))).toEqual([])
      }
  })

  it('keeps its eave past a wall that ends at a point on a straight side', () => {
    for (const z of [3, 2, 4.5]) {
      const doc = house({ nodes: [[-5, 0], [0, 0], [0, z], [0, 6], [-5, 6]], style: 'hip', walls: [[0, 1, 0, z]] })
      const surface = roofSurfaces(doc, doc.roofs.r)
      expect([0.2, z - 0.3, z + 0.1, 5].map((at) => surface({ x: 0.2, z: at }) !== null)).toEqual([true, false, true, true])
      expect(open(doc)).toBe(0)
    }
  })

  it.each([[60, 60], [15, 60], [60, 15], [20, 20]])('leaves a gable of %i and %i degrees where it was, its ridge and its shingles, beside a wall along part of its eave', (pitchDeg, pitchDegB) => {
    for (const ridgeAlongFirstEdge of [true, false]) {
      const doc = house({ nodes: RECT, style: 'gable', patch: { pitchDeg, pitchDegB, ridgeAlongFirstEdge }, walls: [[0, 1.7, 0, 4.1]] })
      const [now, was] = [columnsOf(meshOf(doc)), columnsOf(meshOf(bareOf(doc)))]
      const next = random(7)
      for (let i = 0; i < 400; i++) {
        const p = { x: -5.4 + next() * 5.2, z: -0.4 + next() * 6.8 }
        const [at, before] = [now(p), was(p)]
        expect(at === null).toBe(before === null)
        if (at && before) expect([Math.abs(at.top - before.top) < 1e-4, Math.abs(at.under - before.under) < 1e-4]).toEqual([true, true])
      }
      expect(apart(doc, 200, next)).toEqual([])
      expect(open(doc)).toBe(0)
    }
  })

  it.each([['gable', true], ['gable', false], ['shed', true], ['hip', true]] as const)('lays the shingles of a %s where they were (ridge along the first edge: %s)', (style, ridgeAlongFirstEdge) => {
    // How the texture lies along each slope: u and v as planes over the plan, read off the triangles that face up.
    const laid = (doc: HouseDoc) => {
      const mesh = meshOf(doc)
      const [position, uv] = [mesh.getAttribute('position').array, mesh.getAttribute('uv').array]
      const out = new Set<string>()
      for (let v = 0; v < position.length / 3; v += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => ({ x: position[(v + k) * 3], y: position[(v + k) * 3 + 1], z: position[(v + k) * 3 + 2], u: uv[(v + k) * 2], v: uv[(v + k) * 2 + 1] }))
        const twice = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
        // The slopes alone: they face up, and have some width.
        if (twice < 0.05) continue
        const plane = (of: 'y' | 'u' | 'v') => {
          const [p, q] = [b[of] - a[of], c[of] - a[of]]
          const gx = (q * (b.z - a.z) - p * (c.z - a.z)) / twice
          const gz = (p * (c.x - a.x) - q * (b.x - a.x)) / twice
          return [gx, gz, a[of] - gx * a.x - gz * a.z].map((n) => (Math.round(n * 200) / 200 + 0).toFixed(3)).join()
        }
        out.add(['y', 'u', 'v'].map((of) => plane(of as 'y')).join('|'))
      }
      return [...out].sort()
    }
    const doc = house({ nodes: RECT, style, patch: { ridgeAlongFirstEdge, highEdge: 3 }, walls: [[0, 1.7, 0, 4.1]] })
    const was = laid(bareOf(doc))
    expect(was.length).toBeGreaterThan(0)
    // (The square end of a gable's ridge faces up too, a hair wide.)
    expect(laid(doc).filter((plane) => !was.includes(plane))).toEqual([])
  })

  it('has a hole where a wall stands wholly inside one slope, and stays closed round it', () => {
    const doc = house({ nodes: [[-6, 0], [0, 0], [0, 3], [-3, 3], [-3, 6], [-6, 6]], style: 'hip', overhang: [0.3, 0.3, 1, 0.3, 0.3, 0.3], walls: [[-3, 3.2, -3, 3.9]] })
    expect(roofSurfaces(doc, doc.roofs.r)({ x: -2.95, z: 3.5 })).toBeNull()
    expect(columnsOf(meshOf(doc))({ x: -2.95, z: 3.5 })).toBeNull()
    expect(open(doc)).toBe(0)
    expect(apart(doc, 300, random(5))).toEqual([])
    const cone = house({ cone: { x: 0, z: 0, r: 5 }, style: 'cone', walls: [[3.9, 0.18, 4.5, 0.2, { thickness: 0.05 }]] })
    expect(columnsOf(meshOf(cone))({ x: 4.2, z: 0.19 })).toBeNull()
    expect(columnsOf(meshOf(cone))({ x: 4.2, z: 0.3 })).not.toBeNull()
    expect(open(cone)).toBe(0)
  })

  it('closes a roof two walls cut a hair apart, and a plain hip with no overhang', () => {
    // A hexagonal mansard, one wall square across a corner of its lower slope.
    const hex: Corners = [[-4, 0], [0, 0], [2, 3], [0, 6], [-4, 6], [-6, 3]]
    const mansard = house({ nodes: hex, style: 'mansard', overhang: [0.3, 0.1, 0.1, 0.3, 0, 0], patch: { pitchDeg: 35, pitchDegB: 40, ridgeAlongFirstEdge: true }, angle: 0.297, walls: [[1.109400392450458, 1.6641005886756872, 0.6933752452815364, 1.0400628679223045, { thickness: 0.05 }]] })
    expect(open(mansard)).toBe(0)
    for (const angle of [0, 0.297, 1]) for (const nodes of [RECT, hex, [[-6, 0], [0, 0], [0, 3], [-3, 3], [-3, 6], [-6, 6]] as Corners]) for (const style of ['hip', 'mansard'] as const) expect(open(house({ nodes, style, overhang: 0, walls: [], angle }))).toBe(0)
  })
})

describe('a cone at taller walls, where a review found it wrong', () => {
  it('ends at the block beside it on a terrace its walls close, and lies as it was on the terrace', () => {
    // The terrace's parapets stand on the upper floor and close a room with the block's west wall: the cone is in that
    // room, its eave and a little of its room in the block.
    const terrace: readonly Line[] = [[0, 0, -7, 0], [-7, 0, -7, 6], [-7, 6, 0, 6]]
    for (const x of [-2.7, -2.2, -1.3])
      for (const angle of [0, 0.297]) {
        const [doc, beside] = [house({ cone: { x, z: 3, r: 2.5 }, style: 'cone', walls: [...BLOCK, ...terrace], angle }), house({ cone: { x, z: 3, r: 2.5 }, style: 'cone', walls: BLOCK, angle })]
        expect(roofFacesOf(doc, doc.roofs.r)![0].cuts).toBeDefined()
        const [on, off] = [roofSurfaces(doc, doc.roofs.r), roofSurfaces(beside, beside.roofs.r)]
        const next = random(11)
        for (let i = 0; i < 300; i++) {
          const p = turned({ x: x - 3 + next() * 6, z: next() * 6 }, angle)
          expect(on(p)).toEqual(off(p))
        }
        expect(open(doc)).toBe(0)
      }
  })

  it('stays whole in a room above that holds all of it, and is cut by a wall standing free in that room', () => {
    const inside = (walls: readonly Line[]) => roofFacesOf(house({ cone: { x: 2.5, z: 3, r: 2.4 }, style: 'cone', walls }), house({ cone: { x: 2.5, z: 3, r: 2.4 }, style: 'cone', walls }).roofs.r)![0].cuts
    expect(inside(BLOCK)).toBeUndefined()
    expect(inside([...BLOCK, [0.8, 1, 0.8, 5]])).toBeDefined()
  })

  it('is not cut by a wall its eave only just reaches', () => {
    // The eave's radius is 2.875: the wall's face a millimetre into it, then two centimetres.
    const cuts = (into: number) => {
      const doc = house({ cone: { x: -2.95 + into, z: 3, r: 2.5 }, style: 'cone', walls: BLOCK })
      expect(open(doc)).toBe(0)
      return roofFacesOf(doc, doc.roofs.r)![0].cuts !== undefined
    }
    expect([cuts(0.00105), cuts(0.02)]).toEqual([false, true])
  })

  it('reads the walls anew once one has changed', () => {
    const doc = house({ cone: { x: -1.3, z: 3, r: 2.5 }, style: 'cone', walls: BLOCK })
    const before = roofFacesOf(doc, doc.roofs.r)![0].cuts
    const thicker = { ...doc, walls: { ...doc.walls, t0: { ...doc.walls.t0, thickness: 0.4 } } }
    expect(roofFacesOf({ ...doc }, doc.roofs.r)![0].cuts).toEqual(before)
    expect(roofFacesOf(thicker, doc.roofs.r)![0].cuts).not.toEqual(before)
  })
})

describe('random roofs at random taller walls', () => {
  const SHAPES: Corners[] = [
    RECT,
    [[-5, 1], [0, 0], [0.4, 6], [-5, 5]],
    [[-4, 0], [0, 0], [2, 3], [0, 6], [-4, 6], [-6, 3]],
    [[-6, 0], [0, 0], [0, 3], [-3, 3], [-3, 6], [-6, 6]],
    [[-9, 0], [0, 0], [0, 6], [-3, 6], [-3, 3], [-6, 3], [-6, 6], [-9, 6]],
  ]
  it.each([1, 2, 3, 4, 5, 6])('are closed and drawn as they are read (seed %i)', (seed) => {
    const next = random(seed * 7919)
    const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
    for (let i = 0; i < 40; i++) {
      const walls: Line[] = []
      const cone = i % 4 === 0 ? { x: next() * 6 - 5, z: next() * 6, r: 1 + next() * 3 } : undefined
      const nodes = pick(SHAPES)
      for (let k = 0; k < 1 + Math.floor(next() * 3); k++) {
        const thickness = pick([0.05, 0.15, 0.3, 0.6])
        const at = Math.floor(next() * nodes.length)
        const [[ax, az], [bx, bz]] = [nodes[at], nodes[(at + 1) % nodes.length]]
        const [s, t] = [next(), next()].sort()
        const p: Vec2 = { x: ax + (bx - ax) * s, z: az + (bz - az) * s }
        const q: Vec2 = { x: ax + (bx - ax) * t, z: az + (bz - az) * t }
        if (Math.hypot(q.x - p.x, q.z - p.z) < 0.1) continue
        walls.push([p.x, p.z, q.x, q.z, { thickness }])
        // Now and then one that leaves its end at a slant, or in a curve.
        if (next() < 0.4) walls.push([q.x, q.z, q.x + 4 * next() - 2, q.z + 4 * next() - 2, { thickness, bulge: pick([0, 0, 2.5]) }])
      }
      const style = cone ? 'cone' : nodes.length === 4 ? pick(['gable', 'gable', 'hip', 'shed', 'butterfly', 'mansard'] as const) : pick(['hip', 'mansard'] as const)
      const patch = { pitchDeg: 15 + 5 * Math.floor(next() * 7), pitchDegB: 15 + 5 * Math.floor(next() * 7), ridgeAlongFirstEdge: next() < 0.5 }
      const doc = house({ nodes, cone, style, patch, walls, angle: pick([0, 0, 0.297, Math.PI / 4]), overhang: cone ? pick([0, 0.3, 1]) : nodes.map(() => pick([0, 0.1, 0.3, 1])) })
      const what = `${i}: ${style} ${JSON.stringify({ cone, nodes, walls, patch, overhangs: doc.roofs.r.overhangs })}`
      expect(open(doc), what).toBe(0)
      // A cone is drawn in flat sides between its circle's points.
      expect(apart(doc, 40, next, cone ? 0.05 : 4e-3), what).toEqual([])
    }
  })
})
