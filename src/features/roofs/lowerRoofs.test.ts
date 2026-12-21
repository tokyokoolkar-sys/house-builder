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
import { asMansard } from './mansard'
import { raisedRuns } from './raised'
import { roofFacesOf } from './roofEdges'
import { roofGeometry, roofPlaneFaces } from './roofGeometry'
import { newRoof } from './room'
import { roofSurfaceAt } from './surface'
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
  const out: { x: number; z: number; at: ReturnType<typeof roofSurfaceAt> }[] = []
  for (let i = 0; i <= 120; i++)
    for (let k = 0; k <= 44; k++) {
      const [x, z] = [-5.5123 + i * 0.05, -4.4929 + k * 0.25]
      if (keep(x)) out.push({ x, z, at: roofSurfaceAt(doc, doc.roofs.r, { x, z }) })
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
    const near = (p: number, q: number) => Math.abs(p - q) < 1e-9
    const moved = samples(doc, (x) => x < -0.3).filter(({ x, z, at }) => {
      const was = roofSurfaceAt(bare, bare.roofs.r, { x, z })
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

  it('draws an edge the taller walls leave any of bare as before, however much they cover (round 3 Q3, the whole edge)', () => {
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

  it('leaves a flat roof and a cone as they were', () => {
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
