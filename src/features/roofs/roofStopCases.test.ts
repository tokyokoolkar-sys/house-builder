// v51 phase 5, the cases a review of rules 14 to 17 found wrong, each at its smallest, and random roofs at random taller
// walls: every solid closed (a skylight cuts nothing else), and the surface that walls and the walker read the mesh as drawn.
import { describe, expect, it } from 'vitest'
import '../../core/pick'
import { ROOF_OVERHANG_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { levelTop } from '../../core/levels'
import type { Dormer, HouseDoc, RoofShape, RoofStyle, Vec2, Wall } from '../../core/types'
import { docWith, wall } from '../walls/testDocs'
import { beamsOf } from './beams'
import { dormerFootprints } from './dormers'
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
      expect([ridge.a.x, ridge.b.x].sort((p, q) => p - q)[1]).toBeCloseTo(-thickness / 2, 4)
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
  it.each([0, 0.297, Math.PI / 4])('are closed and drawn as they are read at the lowest pitch and the longest overhang, turned by %f (SPEC v56 rule 17)', (angle) => {
    const next = random(17)
    const low = { pitchDeg: ROOF_PITCH_MIN, pitchDegB: ROOF_PITCH_MIN }
    const check = (made: House) => {
      const doc = house({ overhang: ROOF_OVERHANG_MAX, patch: low, ...made, angle })
      const what = JSON.stringify(made)
      expect(open(doc), what).toBe(0)
      expect(apart(doc, 100, next, made.cone ? 0.05 : 4e-3), what).toEqual([])
    }
    for (const walls of [[], BLOCK, [[0, 1.7, 0, 4.1]], [[0, 0, 0, 6, { thickness: 0.4 }]]] as Line[][]) {
      for (const nodes of SHAPES) {
        // Eaves on both sides of a gap cross once they reach its middle, at whatever overhang: the U's is 3 m wide.
        check({ nodes, style: 'hip', walls, overhang: nodes === SHAPES[4] ? 1.4 : ROOF_OVERHANG_MAX })
        check({ nodes, style: 'mansard', walls, overhang: 0.1, patch: { pitchDegUpper: ROOF_PITCH_MIN } })
        // A flat one's edge goes round the outside of all its eaves together, across the U's gap too.
        check({ nodes, style: 'flat', walls })
      }
      for (const style of ['gable', 'shed', 'butterfly'] as const) for (const ridgeAlongFirstEdge of [true, false]) check({ nodes: RECT, style, walls, patch: { ...low, ridgeAlongFirstEdge } })
      check({ cone: { x: -2.5, z: 3, r: 2.5 }, style: 'cone', walls })
    }
  })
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

/** The texture coordinate of the slope's top over p, as drawn. */
function shingleAt(doc: HouseDoc, p: Vec2): number[] | null {
  const roof = doc.roofs.r
  const faces = roofFacesOf(doc, roof)
  const mesh = roofGeometry(roof, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, roof), dormerFootprints(roof, faces), faces)
  const [at, uv] = [mesh.getAttribute('position').array, mesh.getAttribute('uv').array]
  for (let v = 0; v < at.length / 3; v += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => ({ x: at[(v + k) * 3], z: at[(v + k) * 3 + 2], uv: [uv[(v + k) * 2], uv[(v + k) * 2 + 1]] }))
    const twice = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
    if (twice < 1e-6) continue
    const s = ((b.z - a.z) * (p.x - a.x) - (b.x - a.x) * (p.z - a.z)) / twice
    const t = ((p.z - a.z) * (c.x - a.x) - (p.x - a.x) * (c.z - a.z)) / twice
    if (s >= 0 && t >= 0 && s + t <= 1) return a.uv.map((u, k) => u + (c.uv[k] - u) * s + (b.uv[k] - u) * t)
  }
  return null
}

const OWN: Partial<Wall> = { levelId: 'ground' }
/** Walls of the roof's own level under all four sides, the one at x = 0 as `more` says. */
const under = (more: Partial<Wall> = {}, from = 0, to = 6): readonly Line[] => [[-5, 0, 0, 0, OWN], [0, from, 0, to, { ...OWN, ...more }], [0, 6, -5, 6, OWN], [-5, 6, -5, 0, OWN]]
const beams = { spacing: 0.3, size: 0.1, finish: { kind: 'wood', color: 'sand' } } as const
/** Square to the axes and turned: the clipper's grid, and what is read a hair off a line, are not the same there. */
const ANGLES = [0, 0.37, 2.1] as const

describe('a roof among walls of its own level', () => {
  it.each(['hip', 'gable', 'shed', 'butterfly', 'mansard'] as const)('a %s lowered onto its ordinary walls keeps its eaves', (style) => {
    for (const angle of ANGLES)
      for (const baseOffset of [-0.1, -0.3, -1]) {
        const doc = house({ nodes: RECT, style, overhang: 0.4, patch: { baseOffset, pitchDeg: 35, pitchDegB: 35 }, walls: under(), angle })
        expect(roofFacesOf(doc, doc.roofs.r)?.filter((face) => face.stop !== undefined || face.parts)).toEqual([])
      }
  })

  it('a cone lowered onto its ordinary walls stays whole', () => {
    const doc = house({ cone: { x: 0, z: 0, r: 2.5 }, style: 'cone', patch: { pitchDeg: 30, baseOffset: -0.7 }, walls: [[0.3, -1.5, 2, -1.5, OWN], [2, -1.5, 2, 1.5, OWN], [2, 1.5, 0.3, 1.5, OWN], [0.3, 1.5, 0.3, -1.5, OWN]] })
    expect(roofFacesOf(doc, doc.roofs.r)?.[0].cuts).toBeUndefined()
  })

  it.each(['hip', 'gable', 'shed', 'butterfly'] as const)('a %s keeps its slopes and beams where one of its walls, however thick, is made taller', (style) => {
    for (const angle of ANGLES)
      for (const thickness of [0.05, 0.15, 0.3, 0.6])
        for (const [from, to] of [[0, 6], [0.5, 4]] as const)
          for (const ridgeAlongFirstEdge of [true, false]) {
            const say = `${thickness} ${from} ${ridgeAlongFirstEdge} ${angle}`
            const of = (height?: number) => house({ nodes: RECT, style, patch: { pitchDeg: 22, pitchDegB: 17, ridgeAlongFirstEdge, beams }, walls: under({ thickness, ...(height ? { height } : {}) }, from, to), angle })
            const [tall, plain] = [of(7.5), of()]
            const [now, was] = [roofSurfaces(tall, tall.roofs.r), roofSurfaces(plain, plain.roofs.r)]
            for (const p of [{ x: -1.01, z: 3.01 }, { x: -3.9, z: 1.7 }, { x: -2.2, z: 5.1 }].map((q) => turned(q, angle))) expect(now(p)?.top, say).toBeCloseTo(was(p)!.top, 6)
            expect(now(turned({ x: thickness / 2 + 0.1, z: 3 }, angle)), say).toBeNull()
            expect(open(tall), say).toBe(0)
            expect(apart(tall, 60, random(5)), say).toEqual([])
            // Each beam where it was, less what of it the wall takes: none in the wall or past its face.
            const back = (doc: HouseDoc) => beamsOf(doc, doc.roofs.r).map(({ a, b }) => [a, b].map((p) => ({ ...turned(p, -angle), y: p.y })))
            const [held, before] = [back(tall), back(plain)]
            // Fifteen lines of rafters or more, whatever the angle; only one wholly inside the wall is gone.
            if (style !== 'hip') expect(before.length, say).toBeGreaterThanOrEqual(style === 'shed' ? 15 : 30)
            const inWall = (p: Vec2) => p.x > -thickness / 2 - 1e-3 && (to - from === 6 || (p.z > from - 1e-3 && p.z < to + 1e-3))
            expect(held.length, say).toBeGreaterThanOrEqual(before.filter(([a, b]) => !inWall(a) || !inWall(b)).length)
            for (const [a, b] of held) {
              for (const p of [a, b]) expect(p.x <= -thickness / 2 + 1e-3 || p.z <= from + 1e-3 || p.z >= to - 1e-3, `${say} ${JSON.stringify(p)}`).toBe(true)
              const same = before.find(([c, d]) => {
                const [dx, dz] = [d.x - c.x, d.z - c.z]
                const [length, off] = [Math.hypot(dx, dz), (p: Vec2) => Math.abs((p.x - c.x) * dz - (p.z - c.z) * dx) / Math.hypot(dx, dz)]
                const t = (p: Vec2) => ((p.x - c.x) * dx + (p.z - c.z) * dz) / length ** 2
                return [a, b].every((p) => off(p) < 1e-4 && t(p) > -1e-3 && t(p) < 1 + 1e-3 && Math.abs(c.y + (d.y - c.y) * t(p) - p.y) < 3e-3)
              })
              expect(same, `${say} ${JSON.stringify([a, b])}`).toBeDefined()
            }
          }
  })

  it('a cone stays over a room of its own level that it covers, but for the walls that rise past it', () => {
    const room = (x0: number, x1: number, z: number, height: number): readonly Line[] => [[x0, -z, x1, -z, { ...OWN, height }], [x1, -z, x1, z, { ...OWN, height }], [x1, z, x0, z, { ...OWN, height }], [x0, z, x0, -z, { ...OWN, height }]]
    const cone = { x: 0, z: 0, r: 2.5 }
    for (const angle of ANGLES) {
      const at = (walls: readonly Line[], p: Vec2) => {
        const doc = house({ cone, style: 'cone', patch: { pitchDeg: 30 }, walls, angle })
        expect(open(doc)).toBe(0)
        return roofSurfaces(doc, doc.roofs.r)(turned(p, angle))
      }
      // Four walls that all rise past it where they stand, its tip over the room higher still.
      expect(at(room(-1.7, 1.7, 1.7, 3.8), { x: 0.01, z: 0.02 })).not.toBeNull()
      // One wall of four that rises past it.
      expect(at(room(0.3, 2, 1.5, 3.6), { x: 1.1, z: 0.1 })).not.toBeNull()
      expect(at(room(0.3, 2, 1.5, 3.6), { x: 2, z: 0.1 })).toBeNull()
      // A block that stands higher than the cone all over: cut at its face, however low its far wall is.
      expect(at(room(0.3, 5, 3, 5.8), { x: 1.1, z: 0.1 })).toBeNull()
      for (const far of [3.05, 3.6, 5.8]) expect(at(room(1, 8, 3, 5.8).map((line, i): Line => (i === 1 ? [line[0], line[1], line[2], line[3], { ...OWN, height: far }] : line)), { x: 1.6, z: 0.1 }), `${far}`).toBeNull()
    }
  })
})

describe('dormers and rafters beside a taller wall on part of an edge', () => {
  it('leaves the shingles of a slope with a dormer where they were', () => {
    const next = random(77)
    const pick = <T,>(from: readonly T[]) => from[Math.floor(next() * from.length)]
    let read = 0
    for (let i = 0; i < 150; i++) {
      const [style, angle] = [pick(['shed', 'gable', 'butterfly', 'hip'] as const), pick(ANGLES)]
      const dormer = { id: 'd', at: { x: -1.2 - next() * 1.5, z: 1.5 + next() * 3 }, width: 0.8, frontHeight: 0.4, style: 'gable', pitchDeg: 25 } as Dormer
      const walls: readonly Line[] = [[0, 0.5 + next(), 0, 2.5 + next() * 3]]
      const doc = house({ nodes: RECT, style, patch: { pitchDeg: pick([35, 50, 60]), pitchDegB: 40, ridgeAlongFirstEdge: next() < 0.5, highEdge: pick([1, 3]), dormers: [{ ...dormer, at: turned(dormer.at, angle) }] }, walls, angle })
      for (const p of [{ x: -3.01, z: 4.51 }, { x: -4.4, z: 1.3 }, { x: -0.8, z: 0.21 }].map((q) => turned(q, angle))) {
        const [now, was] = [shingleAt(doc, p), shingleAt(bareOf(doc), p)]
        if (!now || !was) continue
        read++
        now.forEach((u, k) => expect(u, `${i} ${style}`).toBeCloseTo(was[k], 2))
      }
    }
    expect(read).toBeGreaterThan(300)
  })

  it('runs a rafter to the face of the walls at the corner of a block, at every angle', () => {
    for (let turn = 0; turn < 360; turn += 5)
      for (const thickness of [0.15, 0.2]) {
        const angle = (turn * Math.PI) / 180
        const block: readonly Line[] = [[-4, 6, -1, 6, { thickness }], [-1, 6, -1, 9, { thickness }], [-1, 9, -4, 9, { thickness }], [-4, 9, -4, 6, { thickness }]]
        const doc = house({ nodes: RECT, style: 'shed', overhang: 1.2, patch: { highEdge: 0, pitchDeg: 25, beams: { ...beams, spacing: 0.61 } }, walls: block, angle })
        const ends = beamsOf(doc, doc.roofs.r).map(({ a, b }) => [a, b].map((p) => turned(p, -angle)).sort((p, q) => q.z - p.z)[0])
        const [corner] = ends.filter(({ x }) => Math.abs(x + 0.975) < 0.02)
        expect(corner.z, `${turn} ${thickness}`).toBeCloseTo(6 - thickness / 2, 2)
      }
  })

  // A rafter's line right on a face of the walls, or where two of them meet, at every angle: rounding once said which side it is on.
  it.each([
    ['on the middle of the wall at the corner', 0.3, 3.3, -0.15],
    ['on that wall’s face to the block', 0.3, 3.45, -0.15],
    ['on its face to the low roof', 0.3, 3.15, 0.075],
    ['along the face of a long wall', 0.6, null, 0.075],
  ])('ends a rafter %s alike however the house is turned', (_, thickness, to, end) => {
    const block = (z: number): Line[] => [[0, 0, 0, z], [0, z, 4, z], [4, z, 4, 0], [4, 0, 0, 0]]
    const walls = (to === null ? ([[-6, 0, 1, 0]] as Line[]) : block(to)).map(([a, b, c, d]): Line => [a, b, c, d, { thickness }])
    const line = to === null ? 0.3 : 3.3
    for (const style of ['shed', 'gable', 'butterfly'] as const)
      for (let turn = 0; turn < 360; turn += 4) {
        const angle = (turn * Math.PI) / 180
        const doc = house({ nodes: RECT, style, overhang: 0.9, patch: { highEdge: 3, ridgeAlongFirstEdge: false, pitchDeg: 22, pitchDegB: 22, beams: { ...beams, spacing: 0.6 } }, walls, angle })
        const on = beamsOf(doc, doc.roofs.r).map(({ a, b }) => [turned(a, -angle), turned(b, -angle)]).filter((ends) => ends.every(({ z }) => Math.abs(z - line) < 1e-3))
        expect(on.length, `${style} ${turn}`).toBe(style === 'shed' ? 1 : 2)
        expect(Math.max(...on.flat().map(({ x }) => x)), `${style} ${turn}`).toBeCloseTo(end, 3)
      }
  })

  it('keeps the rafter that runs into the wall along a leaning side', () => {
    // The far side leans off the rafters, so the last one runs into the taller wall along it before the roof's middle.
    const nodes: Corners = [[-4.905, -0.271], [0.429, 0.453], [-0.243, 6.434], [-4.806, 6.332]]
    const wall: Line = [-0.243, 6.434, -5.806, 6.31, { thickness: 0.3, offset: 0.075 }]
    for (const angle of ANGLES) {
      const doc = house({ nodes, style: 'shed', patch: { highEdge: 3, pitchDeg: 12, beams }, walls: [wall], angle })
      expect(beamsOf(doc, doc.roofs.r).length, `${angle}`).toBe(beamsOf(bareOf(doc), doc.roofs.r).length)
    }
  })

  it('leaves no stub of a rafter in the corner of two walls', () => {
    // The thick wall's body lies inside its line, the thin one runs out from its end: a rafter past that end comes out
    // between them, over the wall under the eave, for a centimetre.
    for (const angle of ANGLES) {
      const walls: Line[] = [[-5, 2.3688, -5, 0.584, { thickness: 0.6, offset: -0.225 }], [-5, 2.3688, -5.86, 2.3688]]
      const doc = house({ nodes: RECT, style: 'shed', overhang: 1.2, patch: { highEdge: 1, pitchDeg: 40, beams: { ...beams, spacing: 0.61 } }, walls, angle })
      const lengths = beamsOf(doc, doc.roofs.r).map(({ a, b }) => Math.hypot(b.x - a.x, b.z - a.z))
      expect(lengths.length).toBe(9)
      expect(Math.min(...lengths), `${angle}`).toBeGreaterThan(4)
    }
  })

  it('runs a rafter to a wall along a whole side, beside a corner', () => {
    for (const style of ['gable', 'shed', 'butterfly'] as const)
      for (const thickness of [0.3, 0.6])
        for (const walls of [[], [[-4, 0, -2, 0]]] as Line[][])
          for (const angle of ANGLES) {
            const patch = { ridgeAlongFirstEdge: false, highEdge: 1, pitchDeg: 15, pitchDegB: 15, beams }
            const doc = house({ nodes: RECT, style, overhang: 1.2, patch, walls: [[-5, 0, -5, 6, { thickness }], ...walls], angle })
            const across = beamsOf(doc, doc.roofs.r).map(({ a, b }) => [turned(a, -angle), turned(b, -angle)]).filter(([a, b]) => Math.abs(a.z - b.z) < 1e-3)
            for (const [a, b] of across.filter((beam) => Math.min(beam[0].x, beam[1].x) < -3)) expect(Math.min(a.x, b.x), `${style} ${thickness} ${walls.length} ${angle} ${a.z}`).toBeCloseTo(-5 + thickness / 2, 3)
            expect(across.length).toBeGreaterThan(15)
          }
  })

  it('runs the rafters over the eave of a side that is not square to the wall they end at', () => {
    // The far side leans, so the last rafter crosses it and runs on over its eave to the wall at its end.
    const nodes = [[-4.4, 0], [0, 0], [0, 6], [-5, 6]] as [number, number][]
    for (const angle of ANGLES) {
      const doc = house({ nodes, style: 'butterfly', overhang: 1.2, patch: { ridgeAlongFirstEdge: true, pitchDeg: 15, pitchDegB: 15, beams }, walls: [[-8, 0, -2, 0]], angle })
      const ends = beamsOf(doc, doc.roofs.r).map(({ a, b }) => [a, b].map((p) => turned(p, -angle)).sort((p, q) => p.z - q.z)[0]).filter(({ z }) => z < 2)
      const beside = ends.filter(({ x }) => x < -2.1)
      expect(beside.length).toBeGreaterThan(6)
      for (const end of beside) expect(end.z, `${angle} ${end.x}`).toBeCloseTo(0.075, 2)
    }
  })

  it.each([0.15, 0.3, 0.4, 0.6])('keeps the rafters each side of a wall %f m thick', (thickness) => {
    for (const angle of ANGLES) {
      const doc = house({ nodes: RECT, style: 'gable', patch: { ridgeAlongFirstEdge: false, beams }, walls: [[-1.5, 6, -3.5, 6, { thickness }]], angle })
      const all = beamsOf(doc, doc.roofs.r).map((beam) => ({ ...beam, a: { ...turned(beam.a, -angle), y: beam.a.y }, b: { ...turned(beam.b, -angle), y: beam.b.y } }))
      const near = all.filter(({ a, b }) => Math.min(a.z, b.z) > 5.5)
      // Two lines of them past there, one either side of the wall: no fewer than without it, none in the wall (on its face is not).
      expect(near.length).toBe(4)
      for (const { a, b } of near.filter(({ a: end }) => end.z > 6 - thickness / 2 + 1e-3)) expect(Math.max(a.x, b.x) <= -3.5 + 1e-3 || Math.min(a.x, b.x) >= -1.5 - 1e-3).toBe(true)
      const surface = roofSurfaces(doc, doc.roofs.r)
      for (const { a, b, size } of near) expect(surface(turned({ x: (a.x + b.x) / 2, z: a.z }, angle))!.under - size).toBeCloseTo((a.y + b.y) / 2, 5)
    }
  })
})
