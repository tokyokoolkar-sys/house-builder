// v51 phase 5 (SPEC v51 rules 14, 16, 17), swept: a low roof's edge on x = 0, 6 m long, stands along a taller wall over
// part of it only, from its start, to its end or in its middle; the wall is a block's (joined) or stands alone (free),
// is one of the level above or a tall one of the roof's own, on the axes and turned. Measured as areas on the plan, and
// the mesh as drawn against the surface the walker reads. The cone (rule 15) is in coneStops.test.ts.
import polygonClipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping'
import { describe, expect, it } from 'vitest'
import { isSimplePolygon } from '../../core/geometry'
import { levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, RoofStyle } from '../../core/types'
import { wall } from '../walls/testDocs'
import { beamsOf } from './beams'
import { ANY_STYLES, area, BACK, box, CORNERS, FACE, FAR, GABLES, house, NONE, NONE_TURNED, QUAD_STYLES, ring, slopes, turned, withoutUpstairs, type Corner, type Ends } from './lowerRoofSweep.cases'
import { columnsOf, openEdges } from './meshChecks'
import { raisedRuns } from './raised'
import { roofFacesOf } from './roofEdges'
import { roofCutPieces, roofGeometry, roofPlaneFaces, SLOPE_THICKNESS } from './roofGeometry'
import { roofSurfaces } from './surface'

type Kind = 'joined' | 'free'
/** Where along the edge (0 to 6) the taller wall runs. */
const RUNS: [string, number, number][] = [
  ['from its start', 0, 3.6],
  ['to its end', 2.2, 6],
  ['in its middle', 1.7, 4.1],
]
const DEPTH = 4

/** The low roof's house, its taller walls standing along z0 to z1 of the edge: upstairs, or tall walls of the ground floor. */
function partHouse(corner: Corner, style: RoofStyle, patch: Partial<RoofShape>, [z0, z1]: readonly [number, number], kind: Kind, own = false, angle = 0, overhang = 0.3): HouseDoc {
  const doc = withoutUpstairs(house(corner, 'free', style, patch, overhang, 0, angle))
  const lines: Ends[] = kind === 'free' ? [[0, z0, 0, z1]] : [[0, z0, 0, z1], [0, z1, DEPTH, z1], [DEPTH, z1, DEPTH, z0], [DEPTH, z0, 0, z0]]
  lines.forEach(([ax, az, bx, bz], i) => {
    const [a, b] = [turned({ x: ax, z: az }, angle), turned({ x: bx, z: bz }, angle)]
    doc.walls[`t${i}`] = { ...wall(`t${i}`, [a.x, a.z, b.x, b.z]), ...(own ? { levelId: 'ground', heightTo: 'l1' } : { levelId: 'l1' }) }
  })
  return doc
}

const bareOf = (doc: HouseDoc): HouseDoc => {
  const bare = structuredClone(doc)
  for (const id of Object.keys(bare.walls)) if (id.startsWith('t')) delete bare.walls[id]
  return bare
}

/** What the taller wall takes: its footprint and what is behind it as far as it runs, and past a corner it reaches, what is past its face outside the outline. */
function taken(corner: Corner, [z0, z1]: readonly [number, number], kind: Kind): MultiPolygon {
  // Behind a block as deep as it stands; its side walls no further than their own end.
  const run = box(FACE, z0, FAR, z1)
  const block = kind === 'joined' ? polygonClipping.union(run, box(FACE, z0 + FACE, DEPTH, z1 + BACK)) : [run]
  const past = [...(z0 === 0 ? [box(FACE, -FAR, FAR, 0)] : []), ...(z1 === corner.length ? [box(FACE, corner.length, FAR, FAR)] : [])]
  return past.length ? polygonClipping.union(block, polygonClipping.difference(past.length > 1 ? polygonClipping.union(past[0], past[1]) : [past[0]], [ring(corner.nodes)])) : block
}

// On whole hundredths of a millimetre, 100 m off zero: on plain metres the clipper is now and then silently wrong on a
// turned roof (END-LIST 30), and so would be the referee.
const PER = 1e5
const whole = (shape: MultiPolygon): MultiPolygon => shape.map((polygon) => polygon.map((points) => points.map(([x, z]): Pair => [Math.round((x + 100) * PER), Math.round((z + 100) * PER)])))
/** How much of the slopes lies in `region` (m²). */
const within = (faces: readonly Polygon[], region: MultiPolygon) => faces.reduce((sum, face) => sum + area(polygonClipping.intersection(whole([face]), whole(region))), 0) / PER / PER

const meshOf = (doc: HouseDoc) => roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, doc.roofs.r), [], roofFacesOf(doc, doc.roofs.r))
const positions = (doc: HouseDoc) => Array.from(meshOf(doc).getAttribute('position').array)

interface PartCase {
  corner: Corner
  style: RoofStyle
  patch: Partial<RoofShape>
  run: readonly [number, number]
  kind: Kind
  angle: number
  overhang: number
}
const CASES: [string, PartCase][] = []
for (const corner of CORNERS.filter((c) => c.length === 6))
  for (const [where, z0, z1] of RUNS)
    for (const kind of ['joined', 'free'] as Kind[]) {
      const styles = corner.nodes.length === 4 ? [...QUAD_STYLES, ...(corner.name === 'a square corner' ? GABLES : [])] : ANY_STYLES
      for (const [label, style, patch] of styles)
        for (const [angle, overhang] of [[0, 0.3], [0, 0], [0.297, 0.6]])
          CASES.push([`${label} at ${corner.name}, a ${kind} wall ${where}${angle ? ', turned' : ''}, overhang ${overhang}`, { corner, style, patch, run: [z0, z1], kind, angle, overhang }])
    }

describe('a roof edge taller walls cover in part (rule 14)', () => {
  it.each(CASES)('%s', (_, { corner, style, patch, run, kind, angle, overhang }) => {
    const doc = partHouse(corner, style, patch, run, kind, false, angle, overhang)
    // Along a side at a slant the grid rounds the cut, by slivers.
    const none = angle || corner.name !== 'a square corner' ? NONE_TURNED : NONE
    const faces = roofFacesOf(doc, doc.roofs.r)
    // No whole edge is stopped, so every edge keeps its arrows.
    expect(faces?.some((face) => face.stop !== undefined)).toBe(false)
    const planes = roofPlaneFaces(doc.roofs.r, levelTop(doc, 'ground'), faces) ?? []
    expect(planes.filter((face) => !isSimplePolygon(face.polygon))).toEqual([])
    const [roof, bare] = [slopes(doc, angle), slopes(bareOf(doc), angle)]
    const gone = taken(corner, run, kind)
    expect(within(roof, gone)).toBeLessThan(none)
    // Everywhere else it covers what it did.
    const total = (all: typeof roof) => all.reduce((sum, face) => sum + area([face]), 0)
    expect(Math.abs(total(roof) - (total(bare) - within(bare, gone)))).toBeLessThan(none)
    expect(within(bare, gone)).toBeGreaterThan(0.05)

    // Nothing of the mesh (slopes, ends) in the room behind the wall, or past it as far as it runs.
    const inside: number[][] = []
    const position = positions(doc)
    for (let k = 0; k < position.length; k += 3) {
      const { x, z } = turned({ x: position[k], z: position[k + 2] }, -angle)
      if (x > BACK + 1e-4 && x < DEPTH - BACK && z > run[0] + BACK + 1e-4 && z < run[1] - BACK - 1e-4) inside.push([x, z])
    }
    expect(inside).toEqual([])

    // The surface the walker and the walls read is the mesh as drawn, and the roof as it was wherever there is one.
    const surface = roofSurfaces(doc, doc.roofs.r)
    const before = roofSurfaces(bareOf(doc), doc.roofs.r)
    const column = columnsOf(meshOf(doc))
    const wrong: unknown[] = []
    for (let i = 0; i < 26; i++)
      for (let k = 0; k < 30; k++) {
        const p = turned({ x: -1.6131 + i * 0.0917, z: -1.0173 + k * 0.2811 }, angle)
        const [at, was, drawn] = [surface(p), before(p), column(p)]
        if ((at === null) !== (drawn === null)) wrong.push([p, at, drawn])
        else if (at && drawn && (Math.abs(at.top - drawn.top) > 2e-4 || Math.abs(at.under - drawn.under) > 2e-4)) wrong.push([p, at, drawn])
        else if (at && was && (Math.abs(at.top - was.top) > 1e-9 || Math.abs(at.under - was.under) > 1e-9)) wrong.push([p, at, was])
      }
    expect(wrong).toEqual([])

    // Every solid of it is closed, for a cut.
    // (With no overhang a hip's faces have corners along their creases that its triangles skip, wall or no wall.)
    const open = (d: HouseDoc) => roofCutPieces(d.roofs.r, meshOf(d), levelTop(d, 'ground'), raisedRuns(d, d.roofs.r), [], roofFacesOf(d, d.roofs.r)).reduce((sum, { solid }) => sum + openEdges(solid), 0)
    expect(open(doc)).toBeLessThanOrEqual(open(bareOf(doc)))
  })

  it.each([
    ['gable', { ridgeAlongFirstEdge: false }],
    ['gable', { ridgeAlongFirstEdge: true }],
    ['shed', { highEdge: 3 }],
    ['shed', { highEdge: 1 }],
    ['butterfly', { ridgeAlongFirstEdge: true }],
  ] as [RoofStyle, Partial<RoofShape>][])('runs the beams of a %s (%o) to the face where it is cut, and as they were where not', (style, patch) => {
    for (const run of [[0, 3.6], [1.7, 4.1]] as const) {
      const doc = partHouse(CORNERS[1], style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>, run, 'joined')
      const bare = bareOf(doc)
      const ends = (d: HouseDoc) => beamsOf(d, d.roofs.r).flatMap((beam) => [beam.a, beam.b])
      const by = (keep: (z: number) => boolean) => (d: HouseDoc) => ends(d).filter((p) => p.x > -1 && keep(p.z))
      const beside = by((z) => z < run[0] - 0.1 || z > run[1] + 0.1)
      expect(beside(doc)).toEqual(beside(bare))
      const along = by((z) => z > run[0] && z < run[1])
      expect(along(doc).length).toBe(along(bare).length)
      for (const p of along(doc)) expect(p.x).toBeLessThanOrEqual(FACE + 1e-6)
      // Not short of it either, where the beam ran past the face before.
      along(bare).forEach((p, i) => p.x > FACE && expect(along(doc)[i].x).toBeGreaterThan(FACE - 1e-4))
    }
  })

  it('leaves a stub no longer than the wall is thick, and a wall that only ends on the edge, out of it', () => {
    const plain = positions(bareOf(partHouse(CORNERS[1], 'hip', {}, [0, 0.1], 'free')))
    expect(positions(partHouse(CORNERS[1], 'hip', {}, [2, 2.1], 'free'))).toEqual(plain)
    const ends = partHouse(CORNERS[1], 'hip', {}, [2, 4], 'free')
    ends.walls.t0 = { ...ends.walls.t0, a: { x: 0, z: 2 }, b: { x: 3, z: 2 } }
    expect(positions(ends)).toEqual(plain)
  })
})

describe('a tall wall of the roof\'s own level (rule 16)', () => {
  const STYLES = [...QUAD_STYLES, ...GABLES]
  it.each(STYLES)('stops a %s as a wall of the level above does, along part of its edge and along all of it', (_, style, patch) => {
    for (const run of [[0, 6], [0, 3.6], [1.7, 4.1]] as const)
      for (const kind of ['joined', 'free'] as Kind[])
        for (const angle of [0, 0.297]) {
          // Low enough for the 2.8 m the wall rises past it to clear.
          const low = { pitchDeg: 20, pitchDegB: 20, ...patch }
          const above = partHouse(CORNERS[1], style, low, run, kind, false, angle)
          const own = partHouse(CORNERS[1], style, low, run, kind, true, angle)
          expect(positions(own)).toEqual(positions(above))
          expect(roofFacesOf(own, own.roofs.r)?.filter((face) => face.stop !== undefined).length).toBe(run[1] - run[0] === 6 ? 1 : 0)
        }
  })

  it('reads only a wall that rises past the roof where it stands', () => {
    const at = (height: number | undefined, patch: Partial<RoofShape> = {}) => {
      const doc = partHouse(CORNERS[1], 'shed', { highEdge: 1, pitchDeg: 20, ...patch }, [0, 6], 'free', true)
      doc.walls.t0 = { ...doc.walls.t0, heightTo: undefined, height }
      return roofFacesOf(doc, doc.roofs.r)!.some((face) => face.stop !== undefined)
    }
    const doc = partHouse(CORNERS[1], 'shed', { highEdge: 1, pitchDeg: 20 }, [0, 6], 'free', true)
    const high = roofSurfaces(bareOf(doc), doc.roofs.r)({ x: FACE, z: 3 })!.top
    expect(high).toBeGreaterThan(3.5)
    expect([at(undefined), at(high - 0.05), at(high + 0.05)]).toEqual([false, false, true])
    // The shed's low side on it: the same wall, just under the high side before, now clears the roof.
    expect(at(high - 0.05, { highEdge: 3 })).toBe(true)
    // Along its side the roof climbs past the wall's top: the wall does not clear all of it, so the roof goes over it.
    const slant = roofSurfaces(bareOf(doc), { ...doc.roofs.r, highEdge: 0 })
    const [low, top] = [slant({ x: FACE, z: 5.9 })!.top, slant({ x: FACE, z: 0.1 })!.top]
    expect(top - low).toBeGreaterThan(1)
    expect([at((low + top) / 2, { highEdge: 0 }), at(top + 0.3, { highEdge: 0 })]).toEqual([false, true])
  })

  it('never reads a wall "up to roof", which ends at the roof', () => {
    const doc = partHouse(CORNERS[1], 'gable', { ridgeAlongFirstEdge: true }, [0, 6], 'free', true)
    doc.walls.t0 = { ...doc.walls.t0, toRoof: true }
    expect(roofFacesOf(doc, doc.roofs.r)!.some((face) => face.stop !== undefined || face.parts)).toBe(false)
  })

  it('stops the low wing beside a double-height room, and not the roof over that room', () => {
    // The room's own roof lies a level up; the wing's roof on the ground floor meets the room's tall wall.
    const doc = partHouse(CORNERS[1], 'hip', {}, [0, 6], 'joined', true)
    const over = { ...doc.roofs.r, id: 'o', levelId: 'l1', nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 6 }, { x: 0, z: 6 }] }
    doc.roofs.o = over
    expect(roofFacesOf(doc, over)!.some((face) => face.stop !== undefined || face.parts)).toBe(false)
    expect(roofFacesOf(doc, doc.roofs.r)!.map((face) => face.stop)).toEqual([undefined, FACE, undefined, undefined])
  })
})

describe("a gable's eave stopped at a wall (rule 17)", () => {
  const under = (doc: HouseDoc, x: number) => columnsOf(meshOf(doc))({ x, z: 3.011 })
  it.each([[[0, 6]], [[0, 5]]] as [readonly [number, number]][])('is cut plumb where it is stopped, with no wedge left under it (the wall from and to %o)', (run) => {
    const doc = partHouse(CORNERS[1], 'gable', { ridgeAlongFirstEdge: false }, run, 'joined')
    const roof = doc.roofs.r
    const drop = SLOPE_THICKNESS / Math.cos((roof.pitchDeg * Math.PI) / 180)
    const near = under(doc, FACE - 0.001)!
    expect(near.top - near.under).toBeCloseTo(drop, 4)
    // The other eave, over no wall, stays cut square to its slope.
    const far = under(doc, -5 - 0.075 - 0.3 + 0.01)!
    expect(far.top - far.under).toBeLessThan(drop / 2)
    expect(roofSurfaces(doc, roof)({ x: FACE - 0.001, z: 3.011 })!.under).toBeCloseTo(near.under, 5)
  })
})
