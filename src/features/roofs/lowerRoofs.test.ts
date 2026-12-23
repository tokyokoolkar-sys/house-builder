// v49 (round 2 Q5, round 3 Q3): a pitched roof against a taller wall stops at that wall's face. Two 5 x 6 rooms share
// the wall x = 0; the right one is two storeys, so a wall of the level above stands on x = 0 (its faces at x = -0.075
// and x = 0.075). The left room's roof stops at x = -0.075 on that edge: no eave, slab, end or beam past it, and its
// slopes on the planes they had.
import { describe, expect, it } from 'vitest'
import { isSimplePolygon } from '../../core/geometry'
import { levelTop } from '../../core/levels'
import '../../core/pick'
import type { HouseDoc, RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { docWith, wall } from '../walls/testDocs'
import { beamsOf } from './beams'
import { clipFaces, stopBands } from './stopBands'
import type { SlopeFace } from './pitched'
import { pointInPolygon } from '../../core/geometry'
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping'

const ringArea = (ring: readonly Pair[]) => ring.reduce((sum, [x, z], k) => sum + (x * ring[(k + 1) % ring.length][1] - ring[(k + 1) % ring.length][0] * z), 0) / 2
import { asMansard } from './mansard'
import { raisedRuns } from './raised'
import { roofFacesOf } from './roofEdges'
import { roofGeometry, roofPlaneFaces } from './roofGeometry'
import { newRoof } from './room'
import { roofSurfaceAt, roofSurfaces } from './surface'
import { toolChoices } from './toolChoices'

/** the taller wall's face toward the low room */
const FACE = -0.075
const RECT: Vec2[] = [
  { x: -5, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 6 },
  { x: -5, z: 6 },
]
/** The low room with a wing running south past the tall room: the roof's edge 3 is on x = 0. */
const L: Vec2[] = [
  { x: -5, z: -4 },
  { x: -2, z: -4 },
  { x: -2, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 6 },
  { x: -5, z: 6 },
]

type Ends = [number, number, number, number]

/** The two rooms, the left one's roof `r` in `style`; `upper`, the upper level's walls on x = 0. */
function house(style: RoofStyle, patch: Partial<RoofShape> = {}, { nodes = RECT, upper = [[0, 0, 0, 6]] as Ends[], base }: { nodes?: Vec2[]; upper?: Ends[]; base?: number } = {}): HouseDoc {
  const doc = docWith({ s: [-5, 0, 0, 0], m: [0, 0, 0, 6], n: [0, 6, -5, 6], w: [-5, 6, -5, 0], s2: [0, 0, 5, 0], e2: [5, 0, 5, 6], n2: [5, 6, 0, 6] })
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8, ...(base === undefined ? {} : { base }) }]
  const tall: Ends[] = [...upper, [0, 0, 5, 0], [5, 0, 5, 6], [5, 6, 0, 6]]
  tall.forEach((line, i) => (doc.walls[`u${i}`] = { ...wall(`u${i}`, line), levelId: 'l1' }))
  const made = newRoof('r', { nodes, bulges: nodes.map(() => 0) }, { ...toolChoices(), levelId: 'ground', style })
  doc.roofs.r = { ...(style === 'mansard' ? asMansard(made) : made), ...patch }
  return doc
}

/** The same house with the upper level's walls gone. */
function withoutUpstairs(doc: HouseDoc): HouseDoc {
  const bare = structuredClone(doc)
  for (const id of Object.keys(bare.walls)) if (bare.walls[id].levelId === 'l1') delete bare.walls[id]
  return bare
}

function built(doc: HouseDoc) {
  const roof = doc.roofs.r
  const faces = roofFacesOf(doc, roof)
  const top = levelTop(doc, 'ground')
  const mesh = roofGeometry(roof, top, false, undefined, raisedRuns(doc, roof), [], faces)
  const position = mesh.getAttribute('position').array
  let reach = -Infinity
  for (let i = 0; i < position.length; i += 3) reach = Math.max(reach, position[i])
  const planes = roofPlaneFaces(roof, top, faces) ?? []
  return { faces, reach, planes }
}

/**
 * Samples of the roof's surface over the plan, x from -5.5 to 0.5 and z from -4.5 to 6.5, off the lines its faces meet
 * along: by pointInPolygon's rounding, a point on one can fall on neither face where its corners are not round numbers.
 */
function samples(doc: HouseDoc, keep: (x: number) => boolean) {
  const surface = roofSurfaces(doc, doc.roofs.r)
  const out: { x: number; z: number; at: ReturnType<typeof roofSurfaceAt> }[] = []
  for (let i = 0; i <= 120; i++)
    for (let k = 0; k <= 44; k++) {
      const [x, z] = [-5.5123 + i * 0.05, -4.4929 + k * 0.25]
      if (keep(x)) out.push({ x, z, at: surface({ x, z }) })
    }
  return out
}

const CASES: [string, RoofStyle, Partial<RoofShape>, Vec2[]][] = [
  ['a gable with an eave on the taller wall', 'gable', { ridgeAlongFirstEdge: false }, RECT],
  ['a gable with its gable end on the taller wall', 'gable', { ridgeAlongFirstEdge: true }, RECT],
  ['a shed rising away from the taller wall', 'shed', { highEdge: 3 }, RECT],
  ['a shed rising toward the taller wall', 'shed', { highEdge: 1 }, RECT],
  ['a shed with its side on the taller wall', 'shed', { highEdge: 0 }, RECT],
  ['a butterfly with its valley across the taller wall', 'butterfly', { ridgeAlongFirstEdge: true }, RECT],
  ['a butterfly with an eave on the taller wall', 'butterfly', { ridgeAlongFirstEdge: false }, RECT],
  ['a hip', 'hip', {}, RECT],
  ['a mansard', 'mansard', {}, RECT],
  ['an L hip', 'hip', {}, L],
  ['an L mansard', 'mansard', {}, L],
]

describe('a pitched roof against a taller wall (v49 round 2 Q5)', () => {
  it.each(CASES)('stops %s at the wall face, whole and on its own planes', (_, style, patch, nodes) => {
    const doc = house(style, patch, { nodes })
    const { faces, reach, planes } = built(doc)
    expect(faces?.filter((face) => face.stop !== undefined).map((face) => face.stop)).toEqual([FACE])
    // Nothing of it past the face: no eave, slab corner, end piece or plane.
    expect(reach).toBeLessThanOrEqual(FACE + 1e-5)
    expect(Math.max(...planes.flatMap((face) => face.polygon.map((p) => p.x)))).toBeLessThanOrEqual(FACE + 1e-9)
    expect(planes.every((face) => isSimplePolygon(face.polygon))).toBe(true)
    expect(samples(doc, (x) => x > FACE + 1e-6).filter(({ at }) => at !== null)).toEqual([])
    // Its slopes as they were without the taller wall, clear of the cut (an eave cut square to its slope, SPEC R2).
    const bare = withoutUpstairs(doc)
    const before = roofSurfaces(bare, bare.roofs.r)
    const near = (p: number, q: number) => Math.abs(p - q) < 1e-9
    const moved = samples(doc, (x) => x < -0.3).filter(({ x, z, at }) => {
      const was = before({ x, z })
      return !(at === null ? was === null : was !== null && near(at.top, was.top) && near(at.under, was.under))
    })
    expect(moved).toEqual([])
  })

  it.each([
    ['gable', { ridgeAlongFirstEdge: true }],
    ['gable', { ridgeAlongFirstEdge: false }],
    ['gable', { ridgeAlongFirstEdge: true, overhangs: [0.3, 0, 0.3, 0.3] }],
    ['shed', { highEdge: 3 }],
    ['butterfly', { ridgeAlongFirstEdge: true }],
  ] as [RoofStyle, Partial<RoofShape>][])('keeps the beams of a %s inside the face (%o)', (style, patch) => {
    const doc = house(style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>)
    const beams = beamsOf(doc, doc.roofs.r)
    expect(beams.length).toBeGreaterThan(0)
    expect(Math.max(...beams.flatMap((beam) => [beam.a.x, beam.b.x]))).toBeLessThanOrEqual(FACE + 1e-9)
  })

  // v51: such an edge is cut only as far as the walls run (roofPartStops.test.ts).
  it('keeps the eave of an edge the taller walls leave any of bare, however much they cover', () => {
    for (const upper of [[[0, 0, 0, 3.6]], [[0, 0, 0, 5.9]], [[0, 0, 0, 3], [0, 3.2, 0, 6]]] as Ends[][]) {
      const { faces, reach } = built(house('hip', {}, { upper }))
      expect(faces?.some((face) => face.stop !== undefined)).toBe(false)
      expect(reach).toBeGreaterThan(0)
    }
  })

  it('stops an edge two taller walls cover end to end', () => {
    const { faces, reach } = built(house('gable', { ridgeAlongFirstEdge: false }, { upper: [[0, 0, 0, 3], [0, 3, 0, 6]] }))
    expect(faces?.map((face) => face.stop ?? null)).toEqual([null, FACE, null, null])
    expect(reach).toBeLessThanOrEqual(FACE + 1e-5)
  })

  it('brings the eave back when the taller wall goes', () => {
    const doc = house('hip')
    delete doc.walls.u0
    const { faces, reach } = built(doc)
    expect(faces?.some((face) => face.stop !== undefined)).toBe(false)
    expect(reach).toBeGreaterThan(0.3)
  })

  it('takes no stop from a split level starting lower (as the free edges, hasLevelAbove)', () => {
    const { faces } = built(house('shed', { highEdge: 3 }, { base: 2 }))
    expect(faces?.some((face) => face.stop !== undefined)).toBe(false)
  })

  // v51: a cone is cut only where straight taller walls meet it (coneStops.test.ts).
  it('stops no whole edge of a flat roof or a cone', () => {
    for (const doc of [house('flat'), house('cone', {}, { nodes: [{ x: -5, z: 3 }, { x: 0, z: 3 }] })]) {
      if (doc.roofs.r.style === 'cone') doc.roofs.r = { ...doc.roofs.r, bulges: [2.5, 2.5], overhangs: [0.3, 0.3] }
      const top = levelTop(doc, 'ground')
      const bare = withoutUpstairs(doc)
      const mesh = (d: HouseDoc) => Array.from(roofGeometry(d.roofs.r, top, false, undefined, raisedRuns(d, d.roofs.r), [], roofFacesOf(d, d.roofs.r)).getAttribute('position').array)
      expect(roofFacesOf(doc, doc.roofs.r)?.some((face) => face.stop !== undefined) ?? false).toBe(false)
      expect(raisedRuns(doc, doc.roofs.r)).toEqual(raisedRuns(bare, bare.roofs.r))
      if (doc.roofs.r.style === 'flat') expect(mesh(doc)).toEqual(mesh(house('flat')))
    }
  })

  it('leaves its end to the taller wall along it and to no other wall upstairs (the mesh key, raisedRuns)', () => {
    const doc = house('gable', { ridgeAlongFirstEdge: true })
    expect(raisedRuns(doc, doc.roofs.r)).toEqual([[{ x: 0, z: 0 }, { x: 0, z: 6 }, 0.075]])
    doc.walls.u2 = { ...doc.walls.u2, a: { x: 6, z: 0 }, b: { x: 6, z: 6 } }
    expect(raisedRuns(doc, doc.roofs.r)).toEqual([[{ x: 0, z: 0 }, { x: 0, z: 6 }, 0.075]])
  })
})

describe('a lower roof off its rectangle and at corners that are not square (the phase 4 review)', () => {
  /** The taller wall's stretch along the roof's edge on x = 0, with its joins at both ends. */
  const ALONG = [-0.075, 6.075]
  /** Samples of the surface past the face along the wall's stretch, or outside the roof's drawn outline (an eave). */
  const past = (doc: HouseDoc) =>
    samples(doc, (x) => x > FACE + 1e-6).filter(({ x, z, at }) => at !== null && ((z > ALONG[0] && z < ALONG[1]) || !pointInPolygon({ x, z }, doc.roofs.r.nodes)))
  /** Inside the drawn outline, clear of the wall: where the roof covered the room without the level above, and now does not. */
  const holes = (doc: HouseDoc, face = FACE) => {
    const bare = withoutUpstairs(doc)
    const before = roofSurfaces(bare, bare.roofs.r)
    return samples(doc, (x) => x < face - 0.01).filter(({ x, z, at }) => at === null && pointInPolygon({ x, z }, doc.roofs.r.nodes) && before({ x, z }) !== null)
  }
  const beamsReach = (doc: HouseDoc) => {
    const roof = { ...doc.roofs.r, beams: { spacing: 0.6, size: 0.15 } } as RoofShape
    const beams = beamsOf({ ...doc, roofs: { r: roof } }, roof)
    return Math.max(-Infinity, ...beams.flatMap((beam) => [beam.a.x, beam.b.x]))
  }
  const QUAD: Vec2[] = [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5.6, z: 6.5 }]
  const SLANT: Vec2[] = [{ x: -5.3, z: -0.7 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }]
  // `poke`: how far an end strip's corner may stand past the face. A shed's and a butterfly's end strips stand on the
  // builder's own frame, which off the rectangle crosses the face at a slant; each strip is cut where its line crosses
  // it, square, so a corner of it stands up to a centimetre past (inside the wall along it, in the open beyond).
  const CASES: [string, RoofStyle, Partial<RoofShape>, Vec2[], number][] = [
    ['a shed with its high side on the wall, a far corner pulled out', 'shed', { highEdge: 1 }, QUAD, 0.012],
    ['a shed with its side on the wall, a far corner pulled out', 'shed', { highEdge: 0 }, QUAD, 0.012],
    ['a butterfly, a far corner pulled out', 'butterfly', { ridgeAlongFirstEdge: true }, SLANT, 0.012],
    ['a hip meeting the wall at slanted corners', 'hip', {}, SLANT, 1e-5],
    ['a hip with an obtuse corner beside the wall', 'hip', {}, QUAD, 1e-5],
    ['a mansard meeting the wall at slanted corners', 'mansard', {}, SLANT, 1e-5],
    ['a hip on a pentagon, its corner beside the wall obtuse', 'hip', {}, [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -1, z: 7.5 }, { x: -5, z: 7.5 }], 1e-5],
  ]
  it.each(CASES)('stops %s at the face, with no hole over the room', (_, style, patch, nodes, poke) => {
    const doc = house(style, patch, { nodes })
    const { faces, planes } = built(doc)
    expect(faces?.filter((face) => face.stop !== undefined).map((face) => face.stop)).toEqual([FACE])
    expect(planes.every((face) => isSimplePolygon(face.polygon))).toBe(true)
    const top = levelTop(doc, 'ground')
    const position = roofGeometry(doc.roofs.r, top, false, undefined, raisedRuns(doc, doc.roofs.r), [], faces).getAttribute('position').array
    const pokes: number[] = []
    for (let k = 0; k < position.length; k += 3) {
      const [x, z] = [position[k], position[k + 2]]
      // Past the face along the wall, or out in the open beyond its corner; never through into the block.
      if (x > FACE && ((z > ALONG[0] + 1e-6 && z < ALONG[1] - 1e-6) || !pointInPolygon({ x, z }, nodes))) pokes.push(x - FACE)
    }
    expect(Math.max(0, ...pokes)).toBeLessThanOrEqual(poke)
    expect(past(doc)).toEqual([])
    expect(holes(doc)).toEqual([])
    expect(beamsReach(doc)).toBeLessThanOrEqual(FACE + 1e-9)
  })

  it.each([0.15, 0.3])('clears the corner of two taller walls %s m thick a roof wraps round (reflex corners)', (thickness) => {
    // The low roof wraps the tall block's west and north sides: x = 0 from z = 0 to 3, then z = 3 from x = 0 to 5.
    const nodes = [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 3 }, { x: 5, z: 3 }, { x: 5, z: 6 }, { x: -5, z: 6 }]
    const doc = house('hip', {}, { nodes, upper: [[0, 0, 0, 3], [0, 3, 5, 3]] })
    // The block is 5 x 3: its west and north walls (u0, u1), its south wall (u2) and a new east wall.
    for (const id of ['u3', 'u4']) delete doc.walls[id]
    doc.walls.u8 = { ...wall('u8', [5, 0, 5, 3]), levelId: 'l1' }
    for (const id of ['u0', 'u1']) doc.walls[id] = { ...doc.walls[id], thickness }
    const { faces, planes } = built(doc)
    const face = -thickness / 2
    expect(faces?.map((f) => (f.stop === undefined ? null : +f.stop.toFixed(9)))).toEqual([null, face, face, null, null, null])
    expect(planes.every((f) => isSimplePolygon(f.polygon))).toBe(true)
    // Nothing in the two walls, their corner or the block behind them: x past the west face, z short of the north face.
    const block: Polygon = [[[face, -1], [6, -1], [6, 3 - face], [face, 3 - face], [face, -1]]]
    const inside = planes.map((f) => polygonClipping.intersection([[...f.polygon, f.polygon[0]].map((p): Pair => [p.x, p.z])], block))
    expect(inside.flat(2).length === 0 ? 0 : Math.max(...inside.map((m) => m.reduce((sum, polygon) => sum + Math.abs(ringArea(polygon[0])), 0)))).toBeLessThan(1e-9)
    expect(holes(doc, face)).toEqual([])
  })

  it('tags the faces it cuts in two or drops with the planes they came from, unless told not to', () => {
    const face = (polygon: Vec2[]): SlopeFace => ({ polygon, h: 3, g: { x: 0.5, z: 0 }, drop: 0.1 }) as SlopeFace
    const faces = [face([{ x: -2, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 2 }, { x: -2, z: 2 }]), face([{ x: -0.05, z: 2 }, { x: 0, z: 2 }, { x: 0, z: 3 }, { x: -0.05, z: 3 }])]
    const bands = stopBands([{ x: -2, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 3 }, { x: -2, z: 3 }], [0.3, 0.3, 0.3, 0.3], [{ outer: 0.075, inner: 0.075 }, { outer: 0.075, inner: 0.075, stop: -0.075 }, { outer: 0.075, inner: 0.075 }, { outer: 0.075, inner: 0.075 }])
    // The second face lies wholly past the face: gone, so the first carries its plane.
    expect(clipFaces(faces, bands).map((f) => f.plane)).toEqual([0])
    expect(clipFaces(faces, bands, false).map((f) => f.plane)).toEqual([undefined])
  })
})
