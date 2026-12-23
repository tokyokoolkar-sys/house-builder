// R2 P2: every consumer of a pitched roof follows the faces of the walls under its edges (SPEC R2 rules P1-P8, design
// T1 h): what RoofMeshes, the dormers, the beams, the arrows, the walker, Frame all and Add point read is the roof as
// built on its face outline. One case per trap the design names, and a wall thickness edit that leaves a dormer stored.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Column, Dormer, HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseBox } from '../../scene/camera/framing'
import { addShapePoint } from '../../scene/placing/addPoint'
import { meetings, roofReach } from '../../scene/walk/meets'
import { setWallThickness } from '../walls/thickness'
import { raisedTop } from '../walls/toRoof'
import { apexArrow, pitchShiftAfterDrag, ridgeArrow, sideArrow, wedgeArrow } from './arrows'
import { beamsOf } from './beams'
import { fitDormer, newDormer, placeDormerAt, withDormer } from './dormerEdit'
import { fittedDormers } from './dormers'
import { edgeSupports, type EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { commitRoof } from './edit'
import { faceOutline } from './outline'
import { raisedRuns } from './raised'
import { defaultBeams } from './roofCeiling'
import { eaveSupports, flatSupportsOf, roofFacesOf } from './roofEdges'
import { coneSupport, pitchedPiecesOf, reachFromOutline, roofCutPieces, roofGeometry } from './roofGeometry'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const RECT = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]
const ROUND = [at(-3, 0), at(3, 0)]
const OVERHANGS = [0.3, 0.2, 0.4, 0.1]

type Style = RoofShape['style']

function roofOf(style: Style, nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape {
  const round = style === 'cone'
  return {
    id: 'r',
    levelId: 'ground',
    nodes: nodes.map((p) => ({ ...p })),
    bulges: round ? [3, 3] : nodes.map(() => 0),
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: round ? [0.3, 0.3] : nodes.map((_, i) => OVERHANGS[i % OVERHANGS.length]),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...(style === 'shed' ? { highEdge: 1 } : {}),
    ...(style === 'mansard' ? { breakHeight: 1.5, pitchDegUpper: 20, pitchDeg: 60, pitchDegB: 60 } : {}),
    ...patch,
  }
}

/** A house with a centred wall of the given thickness under each edge (null: none there), and the roof. */
function houseUnder(roof: RoofShape, thickness: number | (number | null)[]): HouseDoc {
  const doc = emptyDoc()
  roof.nodes.forEach((a, i) => {
    const t = Array.isArray(thickness) ? thickness[i] : thickness
    if (t === null) return
    const b = roof.nodes[(i + 1) % roof.nodes.length]
    doc.walls['w' + i] = {
      id: 'w' + i,
      levelId: 'ground',
      a: { ...a },
      b: { ...b },
      bulge: roof.bulges[i] ?? 0,
      thickness: t,
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    } as Wall
  })
  doc.roofs.r = roof
  return doc
}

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

/** An edge whose way out points at the mean of the outline's points (an L's inner edges). */
function reflexSide(nodes: readonly Vec2[], i: number): boolean {
  const mean = { x: nodes.reduce((s, p) => s + p.x, 0) / nodes.length, z: nodes.reduce((s, p) => s + p.z, 0) / nodes.length }
  return edgeOut(nodes, i).outBy(mean) > 0
}

const positions = (roof: RoofShape, doc: HouseDoc) =>
  Array.from(roofGeometry(roof, levelTop(doc, roof.levelId), false, flatSupportsOf(doc, roof), raisedRuns(doc, roof), [], roofFacesOf(doc, roof)).getAttribute('position').array)

/** A seeded run of points over the box round the outline, so a failure is the same every time. */
function pointsIn(nodes: Vec2[], count: number): Vec2[] {
  const xs = nodes.map((p) => p.x)
  const zs = nodes.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...zs) - 1, Math.max(...zs) + 1]
  let seed = 11
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: count }, () => at(x0 + (x1 - x0) * next(), z0 + (z1 - z0) * next()))
}

/** The roof's mesh as RoofMeshes builds it against roofSurfaceAt: a ray straight down meets its top first, its underside last. */
function expectMeshOnSurface(doc: HouseDoc, roof: RoofShape) {
  const faces = roofFacesOf(doc, roof)
  const geometry = roofGeometry(roof, levelTop(doc, roof.levelId), false, flatSupportsOf(doc, roof), raisedRuns(doc, roof), [], faces)
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }))
  const ray = new Raycaster()
  let inside = 0
  for (const p of pointsIn(roof.nodes, 40)) {
    ray.set(new Vector3(p.x, 50, p.z), new Vector3(0, -1, 0))
    const heights = ray.intersectObject(mesh, false).map((hit) => hit.point.y)
    const surface = roofSurfaceAt(doc, roof, p)
    if (surface === null) {
      expect(heights).toEqual([])
      continue
    }
    inside += 1
    expect(Math.abs(heights[0] - surface.top)).toBeLessThan(1e-3)
    expect(Math.abs(heights[heights.length - 1] - surface.under)).toBeLessThan(1e-3)
  }
  expect(inside).toBeGreaterThan(0)
}

const STYLES: [string, Style, Vec2[]][] = [
  ['gable', 'gable', RECT],
  ['shed', 'shed', RECT],
  ['butterfly', 'butterfly', RECT],
  ['hip', 'hip', RECT],
  ['hip on an L', 'hip', L],
  ['mansard', 'mansard', RECT],
  ['cone', 'cone', ROUND],
]

/** Edge 0 on a 0.30 wall and edge 2 on a 0.15 one: the gable's ridge moves toward edge 0 (design 1). */
const MIXED = [0.3, 0.3, 0.15, 0.3]

describe('T1 h: on 0.30 walls every consumer reads the roof as built on its wall faces', () => {
  for (const [name, style, nodes] of STYLES) {
    const roof = roofOf(style, nodes)
    const doc = houseUnder(roof, style === 'gable' ? MIXED : 0.3)
    const top = levelTop(doc, roof.levelId)
    const base = top + roof.baseOffset
    const faces = pitchedEdgeFaces(doc, roof)

    it(name + ': the mesh RoofMeshes builds and roofSurfaceAt agree', () => {
      expectMeshOnSurface(doc, roof)
    })

    if (style !== 'cone') {
      it(name + ': each side arrow and wedge sits on its eave line, the overhang out from the outer face, at the slope top', () => {
        const supports = eaveSupports(doc, roof)
        roof.nodes.forEach((_, i) => {
          expect(supports[i]).toBe(faces[i].outer)
          const { out, outBy } = edgeOut(roof.nodes, i)
          for (const spec of [sideArrow(roof, i, base, supports[i], faces), wedgeArrow(roof, i, base, supports[i], faces)]) {
            if (!spec) continue
            // Reach from the drawn line: the overhang plus the outer face, never the face outline's reach on top (no mixing).
            expect(outBy(spec.at)).toBeCloseTo(roof.overhangs[i] + faces[i].outer, 9)
            // The height: the slope's top a hair inside. (An L's inner edges read it a hair toward the outline's mean
            // point, which lies outside them; that is as it was before R2, so they are left out here.)
            if (!reflexSide(roof.nodes, i)) {
              const inside = { x: spec.at.x - out.x * 1e-4, z: spec.at.z - out.z * 1e-4 }
              expect(Math.abs(spec.at.y - roofSurfaceAt(doc, roof, inside)!.top)).toBeLessThan(1e-3)
            }
          }
        })
      })
    }

    if (style === 'cone') {
      it('cone: the apex arrow stands on the tip, its run the rim out to the largest outer face', () => {
        const apex = apexArrow(roof, base, faces)!
        expect(apex.run).toBeCloseTo(3 + reachFromOutline(0.3, coneSupport(faces)), 9)
        expect(apex.run).toBeCloseTo(3 + 0.3 + 0.15, 9)
        expect(Math.abs(apex.at.y - roofSurfaceAt(doc, roof, at(apex.at.x, apex.at.z))!.top)).toBeLessThan(1e-3)
        expect(eaveSupports(doc, roof)).toEqual([0.15, 0.15])
      })
    }
  }

  it('gable: the ridge arrow is over the ridge, which moved toward the 0.30 wall', () => {
    const roof = roofOf('gable', RECT)
    const doc = houseUnder(roof, MIXED)
    const faces = pitchedEdgeFaces(doc, roof)
    const ridge = ridgeArrow(roof, levelTop(doc, roof.levelId), faces)!
    // Edge 0 is z = 0; the ridge runs along x, at z = 2 drawn, 0.0375 toward z = 0 (design 1).
    expect(ridge.at.z).toBeCloseTo(2 - 0.0375, 9)
    const highest = roofSurfaceAt(doc, roof, at(3, ridge.at.z))!.top
    expect(Math.abs(ridge.at.y - highest)).toBeLessThan(1e-3)
    for (const dz of [-0.05, 0.05]) expect(roofSurfaceAt(doc, roof, at(3, ridge.at.z + dz))!.top).toBeLessThan(highest)
  })

  it('gable: the end arrow is at the ridge end, on the outer face of the end wall plus its overhang', () => {
    const roof = roofOf('gable', RECT)
    const doc = houseUnder(roof, MIXED)
    const faces = pitchedEdgeFaces(doc, roof)
    // Edge 1 (x = 6) and edge 3 (x = 0) are the ends.
    for (const i of [1, 3]) {
      const spec = sideArrow(roof, i, 0, faces[i].outer, faces)!
      const { outBy } = edgeOut(roof.nodes, i)
      expect(outBy(spec.at)).toBeCloseTo(roof.overhangs[i] + 0.15, 9)
      expect(spec.at.z).toBeCloseTo(2 - 0.0375, 9)
      expect(spec.at.y).toBeCloseTo(ridgeArrow(roof, 0, faces)!.at.y, 9)
    }
  })

  for (const style of ['gable', 'shed', 'butterfly'] as const) {
    it(style + ': every beam top is the underside less the beam size, all along it', () => {
      const roof = roofOf(style, RECT, { beams: defaultBeams() })
      const doc = houseUnder(roof, style === 'gable' ? MIXED : [0.3, 0.6, 0.15, 0.1])
      const beams = beamsOf(doc, roof)
      expect(beams.length).toBeGreaterThan(3)
      for (const beam of beams) {
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          const p = at(beam.a.x + (beam.b.x - beam.a.x) * t, beam.a.z + (beam.b.z - beam.a.z) * t)
          const y = beam.a.y + (beam.b.y - beam.a.y) * t
          const under = roofSurfaceAt(doc, roof, p)!.under
          expect(Math.abs(under - beam.size - y)).toBeLessThan(1e-6)
        }
      }
    })
  }

  it('gable: the ridge beam runs under the moved ridge', () => {
    const roof = roofOf('gable', RECT, { beams: defaultBeams() })
    const doc = houseUnder(roof, MIXED)
    const ridge = beamsOf(doc, roof).filter((beam) => Math.abs(beam.a.z - beam.b.z) < 1e-9 && Math.abs(beam.b.x - beam.a.x) > 3)
    expect(ridge).toHaveLength(1)
    expect(ridge[0].a.z).toBeCloseTo(2 - 0.0375, 9)
  })

  for (const style of ['gable', 'hip', 'mansard', 'shed'] as const) {
    it(style + ': a dormer stands with its foot on the roof surface at its front', () => {
      // Steep enough that a dormer fits on a 4 m roof.
      const roof = roofOf(style, RECT, style === 'mansard' ? {} : { pitchDeg: 45, pitchDegB: 45 })
      const doc = houseUnder(roof, style === 'gable' ? MIXED : 0.3)
      const faces = pitchedEdgeFaces(doc, roof)
      const spot = style === 'shed' ? at(0.1, 2) : at(3, 0.1)
      const dormer = fitDormer(roof, newDormer(doc, roof, spot, 'd'), { faces })!
      expect(dormer).not.toBeNull()
      const [fitted] = fittedDormers({ ...roof, dormers: [dormer] }, levelTop(doc, roof.levelId), faces)
      expect(Math.abs(fitted.shape.foot - roofSurfaceAt(doc, roof, dormer.at)!.top)).toBeLessThan(1e-6)
    })
  }

  it('gable: an "up to roof" wall tops out at the underside', () => {
    const roof = roofOf('gable', RECT)
    const doc = houseUnder(roof, MIXED)
    doc.walls.w1.toRoof = true
    const wall = doc.walls.w1
    const tops = raisedTop(doc, wall)!
    expect(tops.length).toBeGreaterThan(1)
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
    for (const { s, top } of tops) {
      if (s <= 1e-6 || s >= length - 1e-6) continue
      const p = at(wall.a.x + ((wall.b.x - wall.a.x) * s) / length, wall.a.z + ((wall.b.z - wall.a.z) * s) / length)
      expect(Math.abs(top - roofSurfaceAt(doc, roof, p)!.under)).toBeLessThan(1e-6)
    }
  })
})

describe('the top arrow of a gable on its wall faces', () => {
  it('pitchShiftAfterDrag lifts the ridge by the pull, on 0.30 and mixed walls', () => {
    for (const walls of [0.3, MIXED]) {
      const roof = roofOf('gable', RECT, { pitchDegB: 30 })
      const doc = houseUnder(roof, walls)
      const faces = pitchedEdgeFaces(doc, roof)
      for (const rise of [0.5, -0.4]) {
        const shift = pitchShiftAfterDrag(roof, rise, faces)
        const moved = { ...roof, pitchDeg: roof.pitchDeg + shift, pitchDegB: roof.pitchDegB + shift }
        expect(ridgeArrow(moved, 0, faces)!.at.y - ridgeArrow(roof, 0, faces)!.at.y).toBeCloseTo(rise, 6)
      }
    }
  })
})

describe('the traps the design names', () => {
  it('flat supports never reach a pitched builder: a pitched roof is given no supports, and its eaves sit on wall faces only', () => {
    for (const [, style, nodes] of STYLES) {
      const roof = roofOf(style, nodes)
      // Columns under every edge: the flat rule reads their faces, a pitched roof never does.
      const doc = emptyDoc()
      roof.nodes.forEach((p, i) => {
        doc.columns['c' + i] = { id: 'c' + i, levelId: 'ground', at: { ...p }, shape: 'square', size: 0.5, rotationDeg: 0, finish: { kind: 'plaster', color: 'chalk' } } as unknown as Column
      })
      doc.roofs.r = roof
      expect(flatSupportsOf(doc, roof)).toBeUndefined()
      expect(roofFacesOf(doc, roof)).toEqual(pitchedEdgeFaces(doc, roof))
      expect(eaveSupports(doc, roof).every((s) => s === 0.075)).toBe(true)
      // And a builder handed them anyway would not read them.
      const top = levelTop(doc, roof.levelId)
      const bogus = roof.nodes.map(() => 0.5)
      const faces = pitchedEdgeFaces(doc, roof)
      expect(Array.from(roofGeometry(roof, top, false, bogus, [], [], faces).getAttribute('position').array)).toEqual(
        Array.from(roofGeometry(roof, top, false, undefined, [], [], faces).getAttribute('position').array),
      )
    }
    const flat = roofOf('flat', RECT)
    const doc = houseUnder(flat, 0.3)
    expect(flatSupportsOf(doc, flat)).toEqual(edgeSupports(doc, flat))
    expect(roofFacesOf(doc, flat)).toBeUndefined()
    expect(eaveSupports(doc, flat)).toEqual(edgeSupports(doc, flat))
  })

  it('.map(reach) gets an index: a shed on 0.30 walls reaches each edge its own overhang past the outer face', () => {
    const roof = roofOf('shed', RECT)
    const doc = houseUnder(roof, 0.3)
    const pieces = pitchedPiecesOf(roof, levelTop(doc, roof.levelId), pitchedEdgeFaces(doc, roof))!
    const corners = pieces.faces.flatMap((face) => face.polygon)
    roof.nodes.forEach((_, i) => {
      const { outBy } = edgeOut(roof.nodes, i)
      expect(Math.max(...corners.map(outBy))).toBeCloseTo(OVERHANGS[i] + 0.15, 9)
    })
  })

  it('no reach mixing: from the drawn line the gable end arrow is overhang + outer, on the face frame overhang + 0.075', () => {
    const roof = roofOf('gable', RECT)
    const doc = houseUnder(roof, 0.3)
    const faces = pitchedEdgeFaces(doc, roof)
    const spec = sideArrow(roof, 1, 0, faces[1].outer, faces)!
    const nodes = faceOutline(roof.nodes, faces)
    expect(spec.at.x - 6).toBeCloseTo(0.2 + 0.15, 9)
    expect(spec.at.x - nodes[1].x).toBeCloseTo(reachFromOutline(0.2), 9)
  })

  it('coverOf keeps the drawn edges: an "up to roof" wall thinner than 0.15 under a gable end still takes that end', () => {
    const roof = roofOf('gable', RECT)
    const ends = (doc: HouseDoc) => roofCutPieces(roof, roofGeometry(roof, 3, false, undefined, raisedRuns(doc, roof), [], pitchedEdgeFaces(doc, roof)), 3, raisedRuns(doc, roof), [], pitchedEdgeFaces(doc, roof)).length
    const plain = houseUnder(roof, [0.3, 0.05, 0.3, 0.15])
    const raised = houseUnder(roof, [0.3, 0.05, 0.3, 0.15])
    raised.walls.w1.toRoof = true
    expect(raisedRuns(raised, roof).length).toBeGreaterThan(0)
    expect(ends(raised)).toBeLessThan(ends(plain))
  })

  it('the walker\'s reach covers an overhang of 1 past a 0.60 wall drawn on its outer side, round a square corner', () => {
    const roof = roofOf('hip', RECT, { overhangs: [1, 1, 1, 1] })
    const doc = houseUnder(roof, 0.6)
    expect(roofReach(doc, roof)).toBeGreaterThanOrEqual((1 + 0.3) * Math.SQRT2)
    expect(roofReach(doc, roof)).toBeCloseTo((1 + 0.3) * Math.SQRT2 + 0.1, 9)
  })
})

/** Along the line from \`from\` to \`to\`, in 1 cm steps, the first dormer spot that \`ok\` takes. */
function firstSpot(from: Vec2, to: Vec2, ok: (p: Vec2) => boolean): Vec2 | null {
  const steps = Math.round(Math.hypot(to.x - from.x, to.z - from.z) / 0.01)
  for (let k = 0; k <= steps; k++) {
    const p = at(from.x + ((to.x - from.x) * k) / steps, from.z + ((to.z - from.z) * k) / steps)
    if (ok(p)) return p
  }
  return null
}

const fits = (roof: RoofShape, dormer: Dormer, faces?: readonly EdgeFace[]) => fittedDormers({ ...roof, dormers: [dormer] }, 3, faces).length === 1

describe('dormers on wall faces', () => {
  beforeEach(() => useUI.setState({ toasts: [] }))

  // A hip on 0.30 walls: its slopes reach 0.075 further out than on plain walls, so a dormer can stand nearer its eave.
  const roof = roofOf('hip', RECT, { overhangs: [0, 0, 0, 0], pitchDeg: 45, pitchDegB: 45 })
  const doc = houseUnder(roof, 0.3)
  const faces = pitchedEdgeFaces(doc, roof)
  const dormerAt = (p: Vec2) => newDormer(doc, roof, p, 'd')
  const near = firstSpot(at(3, -0.2), at(3, 1.5), (p) => fits(roof, dormerAt(p), faces)) ?? at(3, 1)
  const onFacesOnly = !fits(roof, dormerAt(near))

  it('there is a spot near the eave where a dormer fits on the wall faces only', () => {
    expect(near).not.toBeNull()
    expect(onFacesOnly).toBe(true)
  })

  it('withDormer and fitDormer fit it against the faces they are given', () => {
    expect(withDormer(roof, dormerAt(near))).toBeNull()
    expect(withDormer(roof, dormerAt(near), faces)).not.toBeNull()
    expect(fitDormer(roof, dormerAt(near), { faces })).toEqual(dormerAt(near))
  })

  it('placeDormerAt places it there, reading the faces from the house', () => {
    useHouse.getState().load(structuredClone(doc))
    expect(placeDormerAt('r', near)).toBe(true)
    const placed = useHouse.getState().doc.roofs.r.dormers!
    expect(placed).toHaveLength(1)
    expect(placed[0].at).toEqual(near)
    expect(placed[0].frontHeight).toBe(dormerAt(near).frontHeight)
  })

  it('commitRoof keeps a dormer that fits on the wall faces', () => {
    const withIt = { ...roof, dormers: [dormerAt(near)] }
    const house = structuredClone(doc)
    house.roofs.r = withIt
    useHouse.getState().load(house)
    commitRoof('Change roof', withIt, { ...withIt, slopes: { kind: 'shingle', color: 'slate' } })
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormerAt(near)])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('the walker meets it: its bodies are in the blockers only on the faces it fits', () => {
    const house = structuredClone(doc)
    house.roofs.r = { ...roof, dormers: [dormerAt(near)] }
    const bare = structuredClone(doc)
    expect(meetings(house).blockers.length).toBeGreaterThan(meetings(bare).blockers.length)
  })
})

describe('a wall thickness edit under a gable with a dormer', () => {
  beforeEach(() => useUI.setState({ toasts: [] }))

  // Walls under the two eaves only: no room, so a thickness edit grows each wall both ways, moving its outer face.
  const roof = roofOf('gable', RECT, { overhangs: [0, 0, 0, 0], pitchDeg: 45, pitchDegB: 45 })
  const start = houseUnder(roof, [0.15, null, 0.15, null])
  delete start.walls.w0.thickness
  delete start.walls.w2.thickness
  const thick = structuredClone(start)
  thick.walls.w0.thickness = 0.3
  // A dormer on slope A whose back just reaches the ridge: on 0.15 walls it fits, and the ridge moving 0.0375 toward
  // the thicker wall takes it out.
  const spot = firstSpot(at(3, 2), at(3, 0), (p) => {
    const d = newDormer(start, roof, p, 'd')
    return fits(roof, d, pitchedEdgeFaces(start, roof)) && !fits(roof, d, pitchedEdgeFaces(thick, roof))
  })

  it('0.15 -> 0.30 -> 0.15 through setWallThickness: the stored dormers never change, the roof comes back, undo restores each step', () => {
    expect(spot).not.toBeNull()
    const dormer = newDormer(start, roof, spot!, 'd')
    const house = structuredClone(start)
    house.roofs.r = { ...roof, dormers: [dormer] }
    useHouse.getState().load(house)
    const docs = [structuredClone(useHouse.getState().doc)]
    const drawn = () => {
      const { doc } = useHouse.getState()
      return { key: JSON.stringify(pitchedEdgeFaces(doc, doc.roofs.r)), positions: positions(doc.roofs.r, doc), fitted: fittedDormers(doc.roofs.r, 3, pitchedEdgeFaces(doc, doc.roofs.r)).length }
    }
    const first = drawn()
    expect(first.fitted).toBe(1)

    expect(setWallThickness('w0', 0.3)).toBe(true)
    docs.push(structuredClone(useHouse.getState().doc))
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormer])
    const middle = drawn()
    // The memo key RoofMeshes reads changes, so the roof is drawn again over its new wall, without the dormer.
    expect(middle.key).not.toBe(first.key)
    expect(middle.positions).not.toEqual(first.positions)
    expect(middle.fitted).toBe(0)

    expect(setWallThickness('w0', 0.15)).toBe(true)
    expect(useHouse.getState().doc.roofs.r.dormers).toEqual([dormer])
    const last = drawn()
    expect(last).toEqual(first)

    useHouse.getState().undo()
    expect(useHouse.getState().doc).toEqual(docs[1])
    expect(drawn()).toEqual(middle)
    useHouse.getState().undo()
    expect(useHouse.getState().doc).toEqual(docs[0])
    expect(drawn()).toEqual(first)
  })
})

describe('Add point and Frame all on wall faces', () => {
  beforeEach(() => useUI.setState({ toasts: [] }))

  it('Add point reaches out to the eave over the wall face, not the flat rule: on 0.10 walls 0.05 out', () => {
    const roof = roofOf('hip', RECT, { overhangs: [0.3, 0.3, 0.3, 0.3] })
    const doc = houseUnder(roof, 0.1)
    // Edge 0 is z = 0, the outside is z < 0; the click reach is 0.3 past the eave, which is 0.3 + 0.05 out.
    useHouse.getState().load(structuredClone(doc))
    expect(addShapePoint('roof', 'r', at(3, -(0.3 + 0.3 + 0.05 + 0.01)))).toBe(false)
    expect(addShapePoint('roof', 'r', at(3, -(0.3 + 0.3 + 0.05 - 0.01)))).toBe(true)
    expect(useHouse.getState().doc.roofs.r.nodes).toHaveLength(5)
  })

  it('Frame all takes in the roof as built on its wall faces', () => {
    const roof = roofOf('gable', RECT, { overhangs: [0, 0, 0, 0] })
    const box = houseBox(houseUnder(roof, 0.3))
    expect(box.max.x).toBeCloseTo(6 + 0.15, 6)
    expect(box.min.z).toBeLessThanOrEqual(-0.15 + 1e-6)
  })
})

/** Some of skeletonHard's outlines, roofed as hips on 0.30 walls (a few as mansards). */
const ring = (...pts: [number, number][]) => pts.map(([x, z]) => at(x, z))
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
const HARD: [string, Vec2[]][] = [
  ['comb3', comb(3)],
  ['comb5', comb(5)],
  ['stairs6', staircase(6)],
  ['rectCollinear', ring([0, 0], [2, 0], [4, 0], [4, 1.5], [4, 3], [1, 3], [0, 3])],
  ['LCollinear', ring([0, 0], [3, 0], [6, 0], [6, 2], [4, 2], [2, 2], [2, 4], [2, 6], [0, 6], [0, 3])],
  ['shortChamfer1mm', ring([0, 0], [4, 0], [4, 2.999], [3.999, 3], [0, 3])],
  ['shortEdgeL', ring([0, 0], [6, 0], [6, 2], [2.001, 2], [2, 2.001], [2, 6], [0, 6])],
  ['needleNotch', ring([0, 0], [6, 0], [6, 4], [3.01, 4], [3, 0.5], [2.99, 4], [0, 4])],
  ['needleSpikeOut', ring([0, 0], [6, 0], [6, 4], [3.01, 4], [3, 9], [2.99, 4], [0, 4])],
  ['nearCollinearReflex', ring([0, 0], [5, 0], [10, -0.001], [10, 3], [0, 3])],
  ['equalUs', ring([0, 0], [6, 0], [6, 4], [4, 4], [4, 2], [2, 2], [2, 4], [0, 4])],
  ['squareNotchCentre', ring([0, 0], [4, 0], [4, 4], [2.5, 4], [2, 2], [1.5, 4], [0, 4])],
  ['vertexEvent', ring([0, 0], [4, 0], [4, 4], [2, 2], [0, 4])],
  ['arrow', ring([0, 0], [2, 1], [4, 0], [2, 4])],
  ['bigCoords', ring([1000, 1000], [1006, 1000], [1006, 1002], [1002, 1002], [1002, 1006], [1000, 1006])],
]

describe("skeletonHard's outlines roofed on 0.30 walls", () => {
  for (const [name, nodes] of HARD) {
    for (const style of ['hip', 'mansard'] as const) {
      it(name + ' as a ' + style + ' builds, cuts, reads and draws its arrows without throwing (the drawn roof is the fallback)', () => {
        for (const ring of [nodes, [...nodes].reverse()]) {
          const roof = roofOf(style, ring, { overhangs: ring.map(() => 0.2) })
          const doc = houseUnder(roof, 0.3)
          const faces = roofFacesOf(doc, roof)
          const top = levelTop(doc, roof.levelId)
          expect(() => {
            const drawn = roofGeometry(roof, top, false, undefined, [], [], faces)
            roofCutPieces(roof, drawn, top, [], [], faces)
            for (const p of pointsIn(roof.nodes, 10)) roofSurfaceAt(doc, roof, p)
            const supports = eaveSupports(doc, roof)
            roof.nodes.forEach((_, i) => {
              sideArrow(roof, i, top, supports[i], faces)
              wedgeArrow(roof, i, top, supports[i], faces)
            })
            pitchedPiecesOf(roof, top, faces)
            fittedDormers({ ...roof, dormers: [newDormer(doc, roof, roof.nodes[0], 'd')] }, top, faces)
          }).not.toThrow()
        }
      })
    }
  }
})
